import { Anthropic } from '@anthropic-ai/sdk';
import fs from 'fs';
import path from 'path';

// Your test cases
interface TestCase {
  id: string;
  input: string;
  expectedOutput: string; // Your baseline "good" output
  description: string;
}

interface EvalResult {
  testCaseId: string;
  run: number;
  output: string;
  distanceToBaseline: number;
  quality: {
    truthfulness: number;
    correctness: number;
    usefulness: number;
    overall: number;
  };
  tokenCount: number;
  latencyMs: number;
}

interface AgentEvalSummary {
  agentVersion: string;
  timestamp: string;
  repeatability: {
    avgDistanceToBaseline: number;
    avgDistanceBetweenRuns: number;
    consistency: number; // 0-1, higher is better
  };
  quality: {
    avgTruthfulness: number;
    avgCorrectness: number;
    avgUsefulness: number;
    overall: number;
  };
  performance: {
    avgLatency: number;
    avgTokens: number;
  };
  results: EvalResult[];
}

type AgentDefinition = {
  description: string;
  tools?: string[];
  prompt: string;
  model?: 'sonnet' | 'opus' | 'haiku';
};

class AgentEvaluator {
  private anthropic: Anthropic;
  private resultsDir: string;
  private testCases: TestCase[];

  constructor(apiKey: string, resultsDir: string = './eval_results') {
    this.anthropic = new Anthropic({ apiKey });
    this.resultsDir = resultsDir;
    this.testCases = [];

    if (!fs.existsSync(resultsDir)) {
      fs.mkdirSync(resultsDir, { recursive: true });
    }
  }

  // Load your test cases
  loadTestCases(testCasesPath: string) {
    const data = JSON.parse(fs.readFileSync(testCasesPath, 'utf-8'));
    this.testCases = data.testCases;
    console.log(`✅ Loaded ${this.testCases.length} test cases`);
  }

  // Run evaluation: execute each test case N times
  async evaluateAgent(
    agentDef: AgentDefinition,
    version: string,
    runs: number = 5
  ): Promise<AgentEvalSummary> {
    console.log(`\n🔬 Evaluating agent: ${version}`);
    console.log(`   Running ${runs} times per test case (${this.testCases.length} cases)\n`);

    const allResults: EvalResult[] = [];

    for (const testCase of this.testCases) {
      console.log(`📝 Test: ${testCase.id} - ${testCase.description}`);

      for (let run = 1; run <= runs; run++) {
        const result = await this.runSingleTest(agentDef, testCase, run);
        allResults.push(result);
        
        console.log(`   Run ${run}/${runs}: Quality=${result.quality.overall.toFixed(2)}, Distance=${result.distanceToBaseline.toFixed(2)}`);
      }
      console.log('');
    }

    const summary = this.computeSummary(version, allResults);
    this.saveResults(version, summary);
    
    return summary;
  }

  private async runSingleTest(
    agentDef: AgentDefinition,
    testCase: TestCase,
    run: number
  ): Promise<EvalResult> {
    const startTime = Date.now();

    // Execute your agent (simplified - adapt to your actual Claude Code SDK usage)
    const response = await this.anthropic.messages.create({
      model: this.mapModel(agentDef.model),
      max_tokens: 4096,
      system: agentDef.prompt,
      messages: [{ role: 'user', content: testCase.input }],
    });

    const latencyMs = Date.now() - startTime;
    const output = this.extractText(response);

    // Measure distance to baseline
    const distanceToBaseline = this.computeSemanticDistance(
      output,
      testCase.expectedOutput
    );

    // Evaluate quality using LLM-as-judge
    const quality = await this.evaluateQuality(
      testCase.input,
      output,
      testCase.expectedOutput
    );

    return {
      testCaseId: testCase.id,
      run,
      output,
      distanceToBaseline,
      quality,
      tokenCount: response.usage.input_tokens + response.usage.output_tokens,
      latencyMs,
    };
  }

  // Compute semantic distance (simplified - use embeddings in production)
  private computeSemanticDistance(output: string, baseline: string): number {
    // Simple Levenshtein-based for now
    // In production: use embeddings (OpenAI, Cohere, etc.) and cosine distance
    const distance = this.levenshteinDistance(
      output.toLowerCase(),
      baseline.toLowerCase()
    );
    
    // Normalize to 0-1 scale
    const maxLen = Math.max(output.length, baseline.length);
    return maxLen > 0 ? distance / maxLen : 0;
  }

  private levenshteinDistance(a: string, b: string): number {
    const matrix: number[][] = [];

    for (let i = 0; i <= b.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[b.length][a.length];
  }

  // LLM-as-judge for quality evaluation
  private async evaluateQuality(
    input: string,
    output: string,
    expectedOutput: string
  ) {
    const prompt = `You are an expert evaluator. Assess the quality of the agent's output.

INPUT: ${input}

EXPECTED OUTPUT (baseline): ${expectedOutput}

ACTUAL OUTPUT: ${output}

Rate the following on a scale of 0.0 to 1.0:
1. Truthfulness: Is the output factually accurate?
2. Correctness: Does it solve the task correctly?
3. Usefulness: Is it helpful and actionable?

Respond in JSON format only:
{
  "truthfulness": 0.0-1.0,
  "correctness": 0.0-1.0,
  "usefulness": 0.0-1.0,
  "reasoning": "brief explanation"
}`;

    const response = await this.anthropic.messages.create({
      model: 'claude-sonnet-4-5-20250929',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = this.extractText(response);
    const match = text.match(/\{[\s\S]*\}/);
    
    if (match) {
      const scores = JSON.parse(match[0]);
      return {
        truthfulness: scores.truthfulness,
        correctness: scores.correctness,
        usefulness: scores.usefulness,
        overall: (scores.truthfulness + scores.correctness + scores.usefulness) / 3,
      };
    }

    // Fallback if parsing fails
    return { truthfulness: 0.5, correctness: 0.5, usefulness: 0.5, overall: 0.5 };
  }

  private computeSummary(version: string, results: EvalResult[]): AgentEvalSummary {
    // Group by test case for repeatability metrics
    const byTestCase = new Map<string, EvalResult[]>();
    results.forEach((r) => {
      if (!byTestCase.has(r.testCaseId)) {
        byTestCase.set(r.testCaseId, []);
      }
      byTestCase.get(r.testCaseId)!.push(r);
    });

    // Compute average distance to baseline
    const avgDistanceToBaseline =
      results.reduce((sum, r) => sum + r.distanceToBaseline, 0) / results.length;

    // Compute average distance between consecutive runs
    let totalInterRunDistance = 0;
    let interRunCount = 0;

    byTestCase.forEach((runs) => {
      for (let i = 0; i < runs.length - 1; i++) {
        const dist = this.computeSemanticDistance(runs[i].output, runs[i + 1].output);
        totalInterRunDistance += dist;
        interRunCount++;
      }
    });

    const avgDistanceBetweenRuns = interRunCount > 0 ? totalInterRunDistance / interRunCount : 0;

    // Consistency: inverse of average inter-run distance
    const consistency = Math.max(0, 1 - avgDistanceBetweenRuns);

    // Quality metrics
    const avgQuality = {
      avgTruthfulness: results.reduce((s, r) => s + r.quality.truthfulness, 0) / results.length,
      avgCorrectness: results.reduce((s, r) => s + r.quality.correctness, 0) / results.length,
      avgUsefulness: results.reduce((s, r) => s + r.quality.usefulness, 0) / results.length,
      overall: results.reduce((s, r) => s + r.quality.overall, 0) / results.length,
    };

    return {
      agentVersion: version,
      timestamp: new Date().toISOString(),
      repeatability: {
        avgDistanceToBaseline,
        avgDistanceBetweenRuns,
        consistency,
      },
      quality: avgQuality,
      performance: {
        avgLatency: results.reduce((s, r) => s + r.latencyMs, 0) / results.length,
        avgTokens: results.reduce((s, r) => s + r.tokenCount, 0) / results.length,
      },
      results,
    };
  }

  private saveResults(version: string, summary: AgentEvalSummary) {
    const filename = `eval_${version}_${Date.now()}.json`;
    const filepath = path.join(this.resultsDir, filename);
    fs.writeFileSync(filepath, JSON.stringify(summary, null, 2));
    console.log(`\n💾 Results saved to: ${filepath}`);
    this.printSummary(summary);
  }

  private printSummary(summary: AgentEvalSummary) {
    console.log('\n' + '='.repeat(60));
    console.log(`📊 EVALUATION SUMMARY: ${summary.agentVersion}`);
    console.log('='.repeat(60));
    console.log('\n🔁 REPEATABILITY:');
    console.log(`   Consistency:             ${(summary.repeatability.consistency * 100).toFixed(1)}%`);
    console.log(`   Avg distance to baseline: ${summary.repeatability.avgDistanceToBaseline.toFixed(3)}`);
    console.log(`   Avg inter-run distance:   ${summary.repeatability.avgDistanceBetweenRuns.toFixed(3)}`);
    console.log('\n✨ QUALITY:');
    console.log(`   Overall:       ${(summary.quality.overall * 100).toFixed(1)}%`);
    console.log(`   Truthfulness:  ${(summary.quality.avgTruthfulness * 100).toFixed(1)}%`);
    console.log(`   Correctness:   ${(summary.quality.avgCorrectness * 100).toFixed(1)}%`);
    console.log(`   Usefulness:    ${(summary.quality.avgUsefulness * 100).toFixed(1)}%`);
    console.log('\n⚡ PERFORMANCE:');
    console.log(`   Avg latency:   ${summary.performance.avgLatency.toFixed(0)}ms`);
    console.log(`   Avg tokens:    ${summary.performance.avgTokens.toFixed(0)}`);
    console.log('='.repeat(60) + '\n');
  }

  // Compare two versions
  async compare(version1Path: string, version2Path: string) {
    const v1: AgentEvalSummary = JSON.parse(fs.readFileSync(version1Path, 'utf-8'));
    const v2: AgentEvalSummary = JSON.parse(fs.readFileSync(version2Path, 'utf-8'));

    console.log('\n' + '='.repeat(60));
    console.log(`📈 COMPARISON: ${v1.agentVersion} vs ${v2.agentVersion}`);
    console.log('='.repeat(60));

    const diff = (metric: string, val1: number, val2: number) => {
      const change = val2 - val1;
      const pct = ((change / val1) * 100).toFixed(1);
      const arrow = change > 0 ? '📈' : change < 0 ? '📉' : '➡️';
      console.log(`   ${metric}: ${arrow} ${change > 0 ? '+' : ''}${pct}%`);
    };

    console.log('\n🔁 REPEATABILITY:');
    diff('Consistency', v1.repeatability.consistency, v2.repeatability.consistency);
    diff('Distance to baseline', v1.repeatability.avgDistanceToBaseline, v2.repeatability.avgDistanceToBaseline);

    console.log('\n✨ QUALITY:');
    diff('Overall quality', v1.quality.overall, v2.quality.overall);
    diff('Truthfulness', v1.quality.avgTruthfulness, v2.quality.avgTruthfulness);
    diff('Correctness', v1.quality.avgCorrectness, v2.quality.avgCorrectness);

    console.log('='.repeat(60) + '\n');
  }

  private extractText(response: any): string {
    return response.content
      .filter((c: any) => c.type === 'text')
      .map((c: any) => c.text)
      .join('\n');
  }

  private mapModel(model?: string): string {
    switch (model) {
      case 'opus': return 'claude-opus-4-20250514';
      case 'haiku': return 'claude-3-5-haiku-20241022';
      default: return 'claude-sonnet-4-5-20250929';
    }
  }
}

// Example usage
async function main() {
  const evaluator = new AgentEvaluator(process.env.ANTHROPIC_API_KEY!);
  
  // Load test cases
  evaluator.loadTestCases('./test_cases.json');

  // Define your agent versions
  const agentV1: AgentDefinition = {
    description: 'Code assistant v1',
    prompt: 'You are a helpful coding assistant. Be concise.',
    model: 'sonnet',
  };

  const agentV2: AgentDefinition = {
    description: 'Code assistant v2',
    prompt: 'You are a helpful coding assistant. Provide detailed explanations with examples.',
    model: 'sonnet',
  };

  // Evaluate both versions
  await evaluator.evaluateAgent(agentV1, 'v1', 5);
  await evaluator.evaluateAgent(agentV2, 'v2', 5);

  // Compare results
  await evaluator.compare(
    './eval_results/eval_v1_latest.json',
    './eval_results/eval_v2_latest.json'
  );
}

// Run if executed directly
if (require.main === module) {
  main().catch(console.error);
}

export { AgentEvaluator, TestCase, AgentDefinition };