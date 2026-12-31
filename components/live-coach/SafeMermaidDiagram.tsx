'use client';

import { useMemo, useState } from 'react';
import { Check, Code2, Copy, Eye } from 'lucide-react';

interface SafeMermaidDiagramProps {
  code: string;
  title?: string;
}

type NodeShape = 'rect' | 'round' | 'diamond' | 'circle' | 'stadium';

interface ParsedNode {
  id: string;
  label: string;
  shape: NodeShape;
}

interface ParsedEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

interface ParsedSequence {
  kind: 'sequence';
  participants: string[];
  messages: Array<{ from: string; to: string; label: string; dashed: boolean }>;
}

interface ParsedGraph {
  kind: 'graph';
  direction: 'TD' | 'LR';
  nodes: ParsedNode[];
  edges: ParsedEdge[];
}

interface ParsedFallback {
  kind: 'fallback';
  diagramType: string;
  lines: string[];
}

type ParsedMermaid = ParsedGraph | ParsedSequence | ParsedFallback;

function cleanLabel(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/<[^>]*>/g, '')
    .slice(0, 64);
}

function parseNodeToken(token: string): ParsedNode | null {
  const t = token.trim();
  if (!t) return null;

  // Match patterns: ID([label]), ID((label)), ID{label}, ID(label), ID[label], or bare ID
  const stadium = /^([A-Za-z0-9_.-]+)\(\[([^\]]+)\]\)$/.exec(t);
  if (stadium) return { id: stadium[1], label: cleanLabel(stadium[2]), shape: 'stadium' };

  const circle = /^([A-Za-z0-9_.-]+)\(\(([^)]+)\)\)$/.exec(t);
  if (circle) return { id: circle[1], label: cleanLabel(circle[2]), shape: 'circle' };

  const diamond = /^([A-Za-z0-9_.-]+)\{([^}]+)\}$/.exec(t);
  if (diamond) return { id: diamond[1], label: cleanLabel(diamond[2]), shape: 'diamond' };

  const round = /^([A-Za-z0-9_.-]+)\(([^)]+)\)$/.exec(t);
  if (round) return { id: round[1], label: cleanLabel(round[2]), shape: 'round' };

  const rect = /^([A-Za-z0-9_.-]+)\[([^\]]+)\]$/.exec(t);
  if (rect) return { id: rect[1], label: cleanLabel(rect[2]), shape: 'rect' };

  const bare = /^([A-Za-z0-9_.-]+)$/.exec(t);
  if (bare) return { id: bare[1], label: bare[1], shape: 'rect' };

  return null;
}

function parseMermaid(code: string): ParsedMermaid {
  const rawLines = code
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  if (rawLines.length === 0) {
    return { kind: 'fallback', diagramType: 'mermaid', lines: [] };
  }

  const header = rawLines[0];
  const headerLower = header.toLowerCase();

  // 1. Sequence Diagram
  if (headerLower.startsWith('sequencediagram')) {
    const participants: string[] = [];
    const addP = (name: string) => {
      const cleaned = cleanLabel(name);
      if (cleaned && !participants.includes(cleaned)) participants.push(cleaned);
    };
    const messages: ParsedSequence['messages'] = [];

    for (const line of rawLines.slice(1)) {
      const pMatch = /^(?:participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i.exec(line);
      if (pMatch) {
        addP(pMatch[2] || pMatch[1]);
        continue;
      }
      const mMatch = /^([^:-]+?)\s*(-->>|->>|-->|->)\s*([^:]+?)\s*:\s*(.+)$/.exec(line);
      if (mMatch) {
        const from = cleanLabel(mMatch[1]);
        const to = cleanLabel(mMatch[3]);
        addP(from);
        addP(to);
        messages.push({
          from,
          to,
          label: cleanLabel(mMatch[4]),
          dashed: mMatch[2].startsWith('--'),
        });
      }
    }

    if (participants.length > 0 && messages.length > 0) {
      return { kind: 'sequence', participants: participants.slice(0, 8), messages: messages.slice(0, 18) };
    }
    return { kind: 'fallback', diagramType: 'sequenceDiagram', lines: rawLines.slice(1) };
  }

  // 2. Flowchart / Graph / StateDiagram
  if (
    headerLower.startsWith('flowchart') ||
    headerLower.startsWith('graph') ||
    headerLower.startsWith('statediagram')
  ) {
    const dirToken = header.split(/\s+/)[1]?.toUpperCase();
    const direction: 'TD' | 'LR' = dirToken === 'LR' || dirToken === 'RL' ? 'LR' : 'TD';
    const nodeMap = new Map<string, ParsedNode>();
    const edges: ParsedEdge[] = [];

    const upsertNode = (node: ParsedNode) => {
      const existing = nodeMap.get(node.id);
      if (!existing || (existing.label === existing.id && node.label !== node.id)) {
        nodeMap.set(node.id, node);
      }
    };

    for (const line of rawLines.slice(1)) {
      if (
        /^(subgraph|end|classDef|class|style|linkStyle|direction)\b/i.test(line)
      ) {
        continue;
      }

      // Handle stateDiagram `[*] --> State`
      const normalizedLine = line.replace(/\[\*\]/g, 'StartEnd((●))');

      // Match edge forms: A -->|label| B, A -- label --> B, A -.-> B, A ==> B, A --> B
      const pipeEdge =
        /^(.+?)\s*(-->|-\.->|==>|---)\s*\|([^|]+)\|\s*(.+)$/.exec(normalizedLine);
      const inlineLabelEdge =
        !pipeEdge
          ? /^(.+?)\s*--\s+([^->]+?)\s+(-->|-\.->|==>)\s*(.+)$/.exec(normalizedLine)
          : null;
      const simpleEdge =
        !pipeEdge && !inlineLabelEdge
          ? /^(.+?)\s*(-->|-\.->|==>|---)\s*(.+)$/.exec(normalizedLine)
          : null;

      if (pipeEdge) {
        const left = parseNodeToken(pipeEdge[1]);
        const right = parseNodeToken(pipeEdge[4]);
        if (left && right) {
          upsertNode(left);
          upsertNode(right);
          edges.push({
            from: left.id,
            to: right.id,
            label: cleanLabel(pipeEdge[3]),
            dashed: pipeEdge[2] === '-.->',
          });
        }
        continue;
      }

      if (inlineLabelEdge) {
        const left = parseNodeToken(inlineLabelEdge[1]);
        const right = parseNodeToken(inlineLabelEdge[4]);
        if (left && right) {
          upsertNode(left);
          upsertNode(right);
          edges.push({
            from: left.id,
            to: right.id,
            label: cleanLabel(inlineLabelEdge[2]),
            dashed: inlineLabelEdge[3] === '-.->',
          });
        }
        continue;
      }

      if (simpleEdge) {
        const left = parseNodeToken(simpleEdge[1]);
        const right = parseNodeToken(simpleEdge[3]);
        if (left && right) {
          upsertNode(left);
          upsertNode(right);
          edges.push({
            from: left.id,
            to: right.id,
            dashed: simpleEdge[2] === '-.->',
          });
        }
        continue;
      }

      const standalone = parseNodeToken(normalizedLine);
      if (standalone) {
        upsertNode(standalone);
      }
    }

    const nodes = Array.from(nodeMap.values()).slice(0, 24);
    if (nodes.length > 0) {
      return { kind: 'graph', direction, nodes, edges: edges.slice(0, 36) };
    }
  }

  return {
    kind: 'fallback',
    diagramType: header.split(/\s+/)[0] || 'mermaid',
    lines: rawLines.slice(1),
  };
}

function GraphSvg({ parsed }: { parsed: ParsedGraph }) {
  // Compute BFS layers for clean topological positioning
  const incoming = new Map<string, number>();
  const adj = new Map<string, string[]>();
  parsed.nodes.forEach((n) => {
    incoming.set(n.id, 0);
    adj.set(n.id, []);
  });
  parsed.edges.forEach((e) => {
    if (adj.has(e.from) && incoming.has(e.to)) {
      adj.get(e.from)!.push(e.to);
      incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
    }
  });

  const levelMap = new Map<string, number>();
  const queue: string[] = [];
  parsed.nodes.forEach((n) => {
    if ((incoming.get(n.id) ?? 0) === 0) {
      levelMap.set(n.id, 0);
      queue.push(n.id);
    }
  });
  if (queue.length === 0 && parsed.nodes[0]) {
    levelMap.set(parsed.nodes[0].id, 0);
    queue.push(parsed.nodes[0].id);
  }

  while (queue.length > 0) {
    const id = queue.shift()!;
    const lvl = levelMap.get(id) ?? 0;
    for (const next of adj.get(id) ?? []) {
      if (!levelMap.has(next)) {
        levelMap.set(next, lvl + 1);
        queue.push(next);
      }
    }
  }
  // Ensure disconnected nodes get assigned
  parsed.nodes.forEach((n, idx) => {
    if (!levelMap.has(n.id)) levelMap.set(n.id, Math.floor(idx / 2));
  });

  const layers = new Map<number, ParsedNode[]>();
  parsed.nodes.forEach((n) => {
    const lvl = levelMap.get(n.id) ?? 0;
    const arr = layers.get(lvl) ?? [];
    arr.push(n);
    layers.set(lvl, arr);
  });

  const isLR = parsed.direction === 'LR';
  const nodeW = 160;
  const nodeH = 48;
  const gapX = isLR ? 70 : 32;
  const gapY = isLR ? 32 : 56;
  const pad = 28;

  const sortedLevels = Array.from(layers.keys()).sort((a, b) => a - b);
  const maxPerLayer = Math.max(
    1,
    ...sortedLevels.map((l) => layers.get(l)?.length ?? 1)
  );

  const pos = new Map<string, { x: number; y: number }>();

  const totalW = isLR
    ? pad * 2 + sortedLevels.length * nodeW + Math.max(0, sortedLevels.length - 1) * gapX
    : pad * 2 + maxPerLayer * nodeW + Math.max(0, maxPerLayer - 1) * gapX;
  const totalH = isLR
    ? pad * 2 + maxPerLayer * nodeH + Math.max(0, maxPerLayer - 1) * gapY
    : pad * 2 + sortedLevels.length * nodeH + Math.max(0, sortedLevels.length - 1) * gapY;

  sortedLevels.forEach((lvl, lIdx) => {
    const group = layers.get(lvl) ?? [];
    group.forEach((node, gIdx) => {
      if (isLR) {
        const colH = group.length * nodeH + (group.length - 1) * gapY;
        const startY = (totalH - colH) / 2;
        pos.set(node.id, {
          x: pad + lIdx * (nodeW + gapX),
          y: startY + gIdx * (nodeH + gapY),
        });
      } else {
        const rowW = group.length * nodeW + (group.length - 1) * gapX;
        const startX = (totalW - rowW) / 2;
        pos.set(node.id, {
          x: startX + gIdx * (nodeW + gapX),
          y: pad + lIdx * (nodeH + gapY),
        });
      }
    });
  });

  return (
    <svg
      viewBox={`0 0 ${Math.max(320, totalW)} ${Math.max(160, totalH)}`}
      className="w-full h-auto max-h-[420px]"
      role="img"
      aria-label="Diagramme pédagogique"
    >
      <defs>
        <marker
          id="learnity-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#FF5218" />
        </marker>
      </defs>

      {/* Edges */}
      {parsed.edges.map((edge, idx) => {
        const a = pos.get(edge.from);
        const b = pos.get(edge.to);
        if (!a || !b) return null;

        const x1 = isLR ? a.x + nodeW : a.x + nodeW / 2;
        const y1 = isLR ? a.y + nodeH / 2 : a.y + nodeH;
        const x2 = isLR ? b.x : b.x + nodeW / 2;
        const y2 = isLR ? b.y + nodeH / 2 : b.y;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;

        const pathD = isLR
          ? `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`
          : `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;

        return (
          <g key={`e-${idx}`}>
            <path
              d={pathD}
              fill="none"
              stroke="#FF5218"
              strokeWidth="2"
              strokeDasharray={edge.dashed ? '5 4' : undefined}
              markerEnd="url(#learnity-arrow)"
              opacity="0.85"
            />
            {edge.label && (
              <g transform={`translate(${mx}, ${my})`}>
                <rect
                  x={-Math.min(64, edge.label.length * 3.6 + 10)}
                  y={-10}
                  width={Math.min(128, edge.label.length * 7.2 + 20)}
                  height={20}
                  rx={6}
                  fill="#FFF7ED"
                  stroke="#FED7AA"
                  strokeWidth="1"
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="10"
                  fontWeight="700"
                  fill="#C2410C"
                >
                  {edge.label.slice(0, 22)}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {parsed.nodes.map((node) => {
        const p = pos.get(node.id);
        if (!p) return null;
        const cx = p.x + nodeW / 2;
        const cy = p.y + nodeH / 2;
        const isDiamond = node.shape === 'diamond';
        const isCircle = node.shape === 'circle';
        const isStadium = node.shape === 'stadium' || node.shape === 'round';

        return (
          <g key={node.id}>
            {isDiamond ? (
              <polygon
                points={`${cx},${p.y - 4} ${p.x + nodeW + 4},${cy} ${cx},${p.y + nodeH + 4} ${p.x - 4},${cy}`}
                fill="#FFF7ED"
                stroke="#FF5218"
                strokeWidth="2"
              />
            ) : isCircle ? (
              <ellipse
                cx={cx}
                cy={cy}
                rx={nodeW / 2.2}
                ry={nodeH / 2}
                fill="#141413"
                stroke="#FF5218"
                strokeWidth="2"
              />
            ) : (
              <rect
                x={p.x}
                y={p.y}
                width={nodeW}
                height={nodeH}
                rx={isStadium ? 24 : 12}
                fill={isStadium ? '#141413' : '#FAF8F4'}
                stroke={isStadium ? '#141413' : '#DFDACE'}
                strokeWidth="1.75"
              />
            )}
            <text
              x={cx}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="11.5"
              fontWeight="700"
              fill={isCircle || isStadium ? '#FAF8F4' : '#141413'}
            >
              {node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function SequenceSvg({ parsed }: { parsed: ParsedSequence }) {
  const colW = 140;
  const padX = 24;
  const topY = 20;
  const rowH = 44;
  const totalW = padX * 2 + parsed.participants.length * colW;
  const totalH = topY + 46 + parsed.messages.length * rowH + 24;

  const getX = (name: string) => {
    const idx = Math.max(0, parsed.participants.indexOf(name));
    return padX + idx * colW + colW / 2;
  };

  return (
    <svg
      viewBox={`0 0 ${Math.max(320, totalW)} ${Math.max(180, totalH)}`}
      className="w-full h-auto max-h-[420px]"
      role="img"
      aria-label="Diagramme de séquence"
    >
      <defs>
        <marker
          id="learnity-seq-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#FF5218" />
        </marker>
      </defs>

      {parsed.participants.map((p) => {
        const x = getX(p);
        return (
          <g key={p}>
            <line
              x1={x}
              y1={topY + 32}
              x2={x}
              y2={totalH - 12}
              stroke="#CFC9BC"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <rect
              x={x - 54}
              y={topY}
              width={108}
              height={32}
              rx={10}
              fill="#141413"
            />
            <text
              x={x}
              y={topY + 16}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="11"
              fontWeight="700"
              fill="#FAF8F4"
            >
              {p.slice(0, 15)}
            </text>
          </g>
        );
      })}

      {parsed.messages.map((m, idx) => {
        const x1 = getX(m.from);
        const x2 = getX(m.to);
        const y = topY + 60 + idx * rowH;
        const midX = (x1 + x2) / 2;
        return (
          <g key={`m-${idx}`}>
            <line
              x1={x1}
              y1={y}
              x2={x2}
              y2={y}
              stroke="#FF5218"
              strokeWidth="2"
              strokeDasharray={m.dashed ? '5 4' : undefined}
              markerEnd="url(#learnity-seq-arrow)"
            />
            <text
              x={midX}
              y={y - 8}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="600"
              fill="#141413"
            >
              {m.label.slice(0, 32)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Pure React SVG Mermaid diagram renderer (strictly XSS-safe: zero innerHTML,
 * zero external eval/script execution) with optional source code toggle.
 */
export function SafeMermaidDiagram({ code, title }: SafeMermaidDiagramProps) {
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const parsed = useMemo(() => parseMermaid(code), [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {title ? `Schéma · ${title}` : 'Schéma Mermaid sécurisé'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSource((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-semibold text-foreground cursor-pointer"
          >
            {showSource ? (
              <>
                <Eye className="w-3 h-3 text-[#FF5218]" />
                <span>Visuel</span>
              </>
            ) : (
              <>
                <Code2 className="w-3 h-3 text-[#FF5218]" />
                <span>Code</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-semibold text-foreground cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" />
                <span>Copié</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copier</span>
              </>
            )}
          </button>
        </div>
      </div>

      {showSource ? (
        <pre className="rounded-xl bg-[#141413] text-[#FAF8F4] p-3.5 text-xs font-mono overflow-x-auto leading-relaxed">
          <code>{code}</code>
        </pre>
      ) : parsed.kind === 'graph' ? (
        <div className="rounded-2xl border border-border bg-white p-3 overflow-x-auto">
          <GraphSvg parsed={parsed} />
        </div>
      ) : parsed.kind === 'sequence' ? (
        <div className="rounded-2xl border border-border bg-white p-3 overflow-x-auto">
          <SequenceSvg parsed={parsed} />
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-white p-4 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
            Aperçu structuré ({parsed.diagramType})
          </p>
          <ul className="space-y-1.5 text-xs text-foreground font-mono">
            {parsed.lines.map((line, i) => (
              <li
                key={i}
                className="rounded-lg bg-muted/60 px-2.5 py-1.5 border border-border/70"
              >
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
