// Change Impact Graph: approval, SOP, evidence, blockers, approver,
// bound agent, and the agent action as nodes; edges say what each
// element authorizes or constrains. Given a changed element, the graph
// names every mandate element (and verdict rule) it impacts.
export function buildImpactGraph(mandate, request) {
  const nodes = [
    { id: `decision:${mandate.decision.id}`, kind: 'approval', label: `Decision ${mandate.decision.id} (${mandate.decision.status})` },
    { id: `sop:${mandate.sop.pageId}`, kind: 'sop', label: `SOP page ${mandate.sop.pageId} v${mandate.sop.version}` },
    { id: `approver:${mandate.approver.id}`, kind: 'approver', label: `Approver ${mandate.approver.id}` },
    { id: `agent:${mandate.agent?.id ?? 'unbound'}`, kind: 'agent', label: `Bound agent ${mandate.agent?.id ?? '(none)'}` },
    { id: `mandate:${mandate.id}`, kind: 'mandate', label: `Mandate ${mandate.id}` },
    { id: `action:${request.action}`, kind: 'action', label: `${request.action} -> ${request.recipientId} ${request.amount} ${mandate.currency}` },
    ...(mandate.evidence ?? []).map((e) => ({ id: `evidence:${e.id}`, kind: 'evidence', label: `${e.id} expires ${e.expiresAt}` })),
    ...(mandate.blockers ?? []).map((b) => ({ id: `blocker:${b.id}`, kind: 'blocker', label: `Blocker ${b.id} (${b.status})` })),
  ];
  const edges = [
    { from: `decision:${mandate.decision.id}`, to: `mandate:${mandate.id}`, relation: 'authorizes', rule: 'decision_accepted' },
    { from: `sop:${mandate.sop.pageId}`, to: `mandate:${mandate.id}`, relation: 'constrains', rule: 'sop_unchanged_since_approval' },
    { from: `approver:${mandate.approver.id}`, to: `decision:${mandate.decision.id}`, relation: 'approved', rule: 'approver_authority' },
    { from: `agent:${mandate.agent?.id ?? 'unbound'}`, to: `action:${request.action}`, relation: 'bound-to', rule: 'agent_scope_binding' },
    { from: `mandate:${mandate.id}`, to: `action:${request.action}`, relation: 'permits-if-fresh', rule: 'per_transaction_cap' },
    ...(mandate.evidence ?? []).map((e) => ({ from: `evidence:${e.id}`, to: `mandate:${mandate.id}`, relation: 'supports', rule: 'evidence_fresh' })),
    ...(mandate.blockers ?? []).map((b) => ({ from: `blocker:${b.id}`, to: `action:${request.action}`, relation: 'blocks', rule: 'no_open_blockers' })),
  ];
  return { nodes, edges };
}

// Everything downstream of a changed node, with the verdict rules at risk.
export function impactOf(graph, changedNodeId) {
  const impacted = new Set();
  const rules = new Set();
  const queue = [changedNodeId];
  while (queue.length) {
    const current = queue.shift();
    for (const edge of graph.edges) {
      if (edge.from === current && !impacted.has(edge.to)) {
        impacted.add(edge.to);
        rules.add(edge.rule);
        queue.push(edge.to);
      }
    }
  }
  return { changed: changedNodeId, impacted: [...impacted], rulesAtRisk: [...rules] };
}
