import http from 'http';
import httpProxy from 'http-proxy';
import fs from 'fs';
import path from 'path';

interface LogEntry {
  timestamp: string;
  sessionId: string;
  type: 'request' | 'response';
  agentName?: string;
  data: any;
}

class ClaudeCodeObservabilityProxy {
  private proxy: httpProxy;
  private sessionId: string;
  private logDir: string;
  private metrics: {
    toolCalls: Array<{ toolName: string; input: any; timestamp: string }>;
    tokens: { input: number; output: number };
    latencies: number[];
  };

  constructor(logDir: string = './claude_logs') {
    this.logDir = logDir;
    this.sessionId = new Date().toISOString().replace(/[:.]/g, '-');
    this.metrics = { toolCalls: [], tokens: { input: 0, output: 0 }, latencies: [] };
    
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    this.proxy = httpProxy.createProxyServer({
      target: 'https://api.anthropic.com',
      changeOrigin: true,
      secure: true,
    });

    this.setupInterception();
  }

  private setupInterception() {
    // Intercept requests
    this.proxy.on('proxyReq', (proxyReq, req: any, res, options) => {
      if (req.method === 'POST') {
        let body = '';
        
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString();
        });

        req.on('end', () => {
          try {
            const requestData = JSON.parse(body);
            this.logRequest(requestData);
          } catch (e) {
            console.error('Failed to parse request:', e);
          }
        });
      }
    });

    // Intercept responses
    this.proxy.on('proxyRes', (proxyRes, req, res) => {
      let body = '';

      proxyRes.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });

      proxyRes.on('end', () => {
        try {
          const responseData = JSON.parse(body);
          this.logResponse(responseData);
        } catch (e) {
          console.error('Failed to parse response:', e);
        }
      });
    });
  }

  private logRequest(data: any) {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      sessionId: this.sessionId,
      type: 'request',
      data: {
        model: data.model,
        system: data.system?.substring(0, 200), // Truncate system prompt
        tools: data.tools?.map((t: any) => t.name) || [],
        maxTokens: data.max_tokens,
      },
    };

    this.writeLog(entry);
  }

  private logResponse(data: any) {
    const startTime = Date.now();
    
    // Extract tool uses
    const toolUses = data.content?.filter((c: any) => c.type === 'tool_use') || [];
    
    toolUses.forEach((toolUse: any) => {
      this.metrics.toolCalls.push({
        toolName: toolUse.name,
        input: toolUse.input,
        timestamp: new Date().toISOString(),
      });
    });

    // Track tokens
    if (data.usage) {
      this.metrics.tokens.input += data.usage.input_tokens || 0;
      this.metrics.tokens.output += data.usage.output_tokens || 0;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      sessionId: this.sessionId,
      type: 'response',
      data: {
        toolUses: toolUses.map((t: any) => ({
          name: t.name,
          id: t.id,
          input: t.input,
        })),
        usage: data.usage,
        stopReason: data.stop_reason,
      },
    };

    this.writeLog(entry);
  }

  private writeLog(entry: LogEntry) {
    const logFile = path.join(this.logDir, `${this.sessionId}.jsonl`);
    fs.appendFileSync(logFile, JSON.stringify(entry) + '\n');
  }

  public getMetrics() {
    return {
      sessionId: this.sessionId,
      totalToolCalls: this.metrics.toolCalls.length,
      toolBreakdown: this.getToolBreakdown(),
      totalTokens: this.metrics.tokens.input + this.metrics.tokens.output,
      inputTokens: this.metrics.tokens.input,
      outputTokens: this.metrics.tokens.output,
    };
  }

  private getToolBreakdown() {
    const breakdown: Record<string, number> = {};
    this.metrics.toolCalls.forEach((call) => {
      breakdown[call.toolName] = (breakdown[call.toolName] || 0) + 1;
    });
    return breakdown;
  }

  public start(port: number = 8888) {
    const server = http.createServer((req, res) => {
      this.proxy.web(req, res);
    });

    server.listen(port, () => {
      console.log(`🔍 Claude Code Observability Proxy running on http://localhost:${port}`);
      console.log(`📊 Logs writing to: ${this.logDir}`);
      console.log(`\nSet environment variable:`);
      console.log(`  export ANTHROPIC_BASE_URL=http://localhost:${port}`);
    });

    return server;
  }
}

// Usage
const proxy = new ClaudeCodeObservabilityProxy('./claude_logs');
const server = proxy.start(8888);

// Cleanup on exit
process.on('SIGINT', () => {
  console.log('\n\n📊 Session Metrics:');
  console.log(JSON.stringify(proxy.getMetrics(), null, 2));
  server.close();
  process.exit(0);
});
