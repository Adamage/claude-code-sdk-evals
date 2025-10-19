import React, { useState, useEffect } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell } from 'recharts';
import { Activity, Zap, AlertCircle, Clock } from 'lucide-react';

const MetricsDashboard = () => {
  // Sample data - in real use, load from your JSONL logs
  const [metrics, setMetrics] = useState({
    sessions: [
      {
        id: "20240119_143022",
        toolCalls: 15,
        tokens: 12450,
        avgLatency: 1250,
        errors: 0
      },
      {
        id: "20240119_150312",
        toolCalls: 8,
        tokens: 8920,
        avgLatency: 980,
        errors: 1
      }
    ],
    toolBreakdown: [
      { name: "bash_execute", count: 12 },
      { name: "file_edit", count: 8 },
      { name: "web_search", count: 3 }
    ],
    latencyOverTime: [
      { time: "14:30", latency: 1200 },
      { time: "14:31", latency: 1100 },
      { time: "14:32", latency: 1350 },
      { time: "14:33", latency: 980 },
      { time: "14:34", latency: 1050 }
    ]
  });

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

  const MetricCard = ({ icon: Icon, title, value, unit, color }) => (
    <div className="bg-white rounded-lg shadow p-6 border-l-4" style={{ borderColor: color }}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-600 mb-1">{title}</p>
          <p className="text-3xl font-bold text-gray-900">
            {value}
            <span className="text-lg text-gray-500 ml-1">{unit}</span>
          </p>
        </div>
        <Icon className="w-10 h-10" style={{ color }} />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            Claude Code Agent Observability
          </h1>
          <p className="text-gray-600">
            Monitor tool usage, performance, and system prompts effectiveness
          </p>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <MetricCard
            icon={Activity}
            title="Total Tool Calls"
            value={metrics.toolBreakdown.reduce((sum, t) => sum + t.count, 0)}
            unit="calls"
            color="#3b82f6"
          />
          <MetricCard
            icon={Zap}
            title="Avg Latency"
            value={1125}
            unit="ms"
            color="#10b981"
          />
          <MetricCard
            icon={Clock}
            title="Sessions Today"
            value={metrics.sessions.length}
            unit=""
            color="#f59e0b"
          />
          <MetricCard
            icon={AlertCircle}
            title="Errors"
            value={metrics.sessions.reduce((sum, s) => sum + s.errors, 0)}
            unit=""
            color="#ef4444"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          {/* Tool Usage Breakdown */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold mb-4 text-gray-900">
              Tool Usage Breakdown
            </h2>
            <div className="flex items-center justify-center">
              <PieChart width={300} height={300}>
                <Pie
                  data={metrics.toolBreakdown}
                  cx={150}
                  cy={150}
                  labelLine={false}
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="count"
                >
                  {metrics.toolBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </div>
          </div>

          {/* Latency Over Time */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold mb-4 text-gray-900">
              Latency Trend
            </h2>
            <LineChart width={400} height={300} data={metrics.latencyOverTime}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="time" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="latency" stroke="#3b82f6" strokeWidth={2} />
            </LineChart>
          </div>
        </div>

        {/* Session History */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-semibold mb-4 text-gray-900">
            Recent Sessions
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-900">
                    Session ID
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-900">
                    Tool Calls
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-900">
                    Tokens
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-900">
                    Avg Latency
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-900">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {metrics.sessions.map((session) => (
                  <tr key={session.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-mono text-gray-900">
                      {session.id}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {session.toolCalls}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {session.tokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {session.avgLatency}ms
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          session.errors === 0
                            ? 'bg-green-100 text-green-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {session.errors === 0 ? 'Success' : `${session.errors} Errors`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* System Prompt Performance */}
        <div className="bg-white rounded-lg shadow p-6 mt-6">
          <h2 className="text-xl font-semibold mb-4 text-gray-900">
            System Prompt Insights
          </h2>
          <div className="space-y-4">
            <div className="border-l-4 border-blue-500 pl-4">
              <p className="text-sm font-semibold text-gray-900 mb-1">
                Tool Selection Accuracy
              </p>
              <p className="text-sm text-gray-600">
                Agent selected appropriate tools in 94% of cases
              </p>
            </div>
            <div className="border-l-4 border-green-500 pl-4">
              <p className="text-sm font-semibold text-gray-900 mb-1">
                Error Recovery
              </p>
              <p className="text-sm text-gray-600">
                Successfully recovered from 3/3 tool execution errors
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MetricsDashboard;