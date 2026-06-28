import * as d3 from "d3";
import { sankey, sankeyLinkHorizontal } from "d3-sankey";
import { publicFinances } from "./data/public-finances.js";
import "./styles.css";

const scenarioStorageKey = "flux-publics-scenario-v2";

const state = {
  mode: "overview",
  scenario: false,
  selectedId: "apu-root",
  overrides: loadScenario(),
};

document.querySelector("#app").innerHTML = `
  <header class="hero">
    <div>
      <p class="eyebrow">Flux financiers publics</p>
      <h1>${publicFinances.meta.label}</h1>
      <p class="lede">
        Une lecture interactive des ressources, dépenses, acteurs et fonctions des administrations publiques françaises.
      </p>
    </div>
    <div class="source-pill">${publicFinances.meta.perimeter} · ${publicFinances.meta.unit}</div>
  </header>

  <main class="workspace">
    <section class="toolbar" aria-label="Contrôles du graphique">
      <div class="segmented" role="group" aria-label="Vue">
        <button type="button" data-mode="overview">Synthèse APU 2025</button>
        <button type="button" data-mode="functions">Annexe COFOG 2024</button>
        <button type="button" data-mode="actors">Acteurs COFOG 2024</button>
      </div>
      <label class="switch">
        <input id="scenarioToggle" type="checkbox" />
        <span>Après (scénario modifiable)</span>
      </label>
      <button class="ghost" type="button" id="resetScenario">Réinitialiser</button>
      <button class="ghost" type="button" id="exportScenario">Exporter JSON</button>
    </section>

    <section class="summary" id="summary"></section>

    <section class="layout">
      <div class="chart-panel">
        <div class="chart-title">
          <div>
            <h2 id="chartTitle">Synthèse APU 2025</h2>
            <p id="chartSubtitle"></p>
          </div>
          <div class="legend">
            <span><i class="swatch tax"></i> Prélèvements</span>
            <span><i class="swatch revenue"></i> Ressources</span>
            <span><i class="swatch finance"></i> Dette / intérêts</span>
            <span><i class="swatch expense"></i> Dépenses</span>
          </div>
        </div>
        <div class="svg-wrap">
          <svg id="sankey" role="img" aria-label="Diagramme de Sankey des flux financiers publics"></svg>
        </div>
      </div>
      <aside class="detail" id="detail" aria-live="polite"></aside>
    </section>

    <section class="sources">
      <h2>Sources et périmètre</h2>
      <p>${publicFinances.meta.note}</p>
      <div class="source-links">
        ${publicFinances.sources
          .map((source) => `<a href="${source.url}" target="_blank" rel="noreferrer">${source.label}</a>`)
          .join("")}
      </div>
    </section>
  </main>
`;

wireControls();
render();

function wireControls() {
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.mode;
      state.selectedId = defaultSelectionForMode(state.mode);
      render();
    });
  });

  document.querySelector("#scenarioToggle").addEventListener("change", (event) => {
    state.scenario = event.target.checked;
    render();
  });

  document.querySelector("#resetScenario").addEventListener("click", () => {
    state.overrides = {};
    saveScenario();
    render();
  });

  document.querySelector("#exportScenario").addEventListener("click", exportScenario);
}

function render() {
  document.body.classList.toggle("scenario-active", state.scenario);
  document.querySelector("#scenarioToggle").checked = state.scenario;
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === state.mode);
  });

  const graph =
    state.mode === "overview" ? buildOverviewGraph() : state.mode === "functions" ? buildFunctionGraph() : buildActorGraph();

  if (!graph.nodeById.has(state.selectedId)) {
    state.selectedId = graph.defaultSelectedId;
  }

  renderSummary(graph);
  renderTitles(graph);
  renderSankey(graph);
  renderDetail(graph);
}

function buildOverviewGraph() {
  const nodes = [
    {
      id: "resources-root",
      label: "Ressources publiques",
      kind: "revenue",
      family: "Recettes 2025",
      layer: 1,
      description:
        "Total des recettes publiques des administrations publiques en 2025, hors besoin de financement.",
      editable: false,
    },
    {
      id: "apu-root",
      label: "Administrations publiques",
      kind: "central",
      family: "Synthèse consolidée",
      layer: 2,
      description:
        "Pot commun consolidé des administrations publiques : les recettes et le besoin de financement couvrent les dépenses publiques.",
      editable: false,
    },
  ];
  const links = [];

  const resources = publicFinances.poster.resources.map((item) => withScenarioValue(item));
  const expenseGroups = publicFinances.poster.expenseGroups.map((group) => {
    const items = group.items.map((item) => withScenarioValue({ ...item, family: group.label }));
    return {
      ...group,
      items,
      value: sum(items),
      baseValue: sum(group.items),
    };
  });
  const resourceTotal = sum(resources);
  const expenseTotal = sum(expenseGroups);
  const financingNeed = expenseTotal - resourceTotal;
  const baseResourceTotal = sum(publicFinances.poster.resources);
  const baseExpenseTotal = d3.sum(publicFinances.poster.expenseGroups, (group) => sum(group.items));
  const baseFinancingNeed = baseExpenseTotal - baseResourceTotal;

  const resourcesRoot = nodes.find((node) => node.id === "resources-root");
  const apuRoot = nodes.find((node) => node.id === "apu-root");
  resourcesRoot.value = resourceTotal;
  resourcesRoot.baseValue = baseResourceTotal;
  apuRoot.value = Math.max(resourceTotal + Math.max(0, financingNeed), expenseTotal);
  apuRoot.baseValue = Math.max(baseResourceTotal + Math.max(0, baseFinancingNeed), baseExpenseTotal);

  resources.forEach((item) => {
    nodes.push({ ...item, side: "in", layer: 0, editable: true });
    links.push({ source: item.id, target: "resources-root", value: Math.max(0, item.value), kind: item.kind });
  });
  links.push({ source: "resources-root", target: "apu-root", value: resourceTotal, kind: "revenue" });

  if (financingNeed >= 0) {
    nodes.push({
      id: "deficit",
      label: "Besoin de financement",
      value: financingNeed,
      baseValue: baseFinancingNeed,
      kind: "finance",
      family: "Solde public",
      layer: 1,
      description:
        "Différence entre les dépenses et les recettes des administrations publiques. C'est le déficit public au sens de la capacité ou besoin de financement.",
      editable: false,
      derived: true,
      side: "in",
    });
    links.push({ source: "deficit", target: "apu-root", value: financingNeed, kind: "finance" });
  } else {
    nodes.push({
      id: "surplus",
      label: "Capacité de financement",
      value: Math.abs(financingNeed),
      baseValue: 0,
      kind: "surplus",
      family: "Solde public",
      layer: 3,
      description: "Excédent public dans le scénario courant.",
      editable: false,
      derived: true,
      side: "out",
    });
    links.push({ source: "apu-root", target: "surplus", value: Math.abs(financingNeed), kind: "surplus" });
  }

  expenseGroups.forEach((group) => {
    nodes.push({
      id: group.id,
      label: group.label,
      value: group.value,
      baseValue: group.baseValue,
      kind: group.kind,
      family: group.family,
      layer: 3,
      side: "out",
      description: group.description,
      editable: false,
      detailItems: group.items,
    });
    links.push({ source: "apu-root", target: group.id, value: Math.max(0, group.value), kind: group.kind });

    group.items.forEach((item) => {
      nodes.push({
        ...item,
        side: "out",
        layer: 4,
        editable: true,
        description: `Sous-poste 2025 de « ${group.label} ».`,
      });
      links.push({ source: group.id, target: item.id, value: Math.max(0, item.value), kind: item.kind });
    });
  });

  return finishGraph({
    view: "overview",
    rootId: "apu-root",
    defaultSelectedId: "apu-root",
    nodes,
    links,
    totals: {
      resourceTotal,
      expenseTotal,
      financingNeed,
      baseResourceTotal,
      baseExpenseTotal,
      baseFinancingNeed,
    },
  });
}

function buildFunctionGraph() {
  const functionById = new Map(publicFinances.functions2024.functions.map((item) => [item.id, item]));
  const nodes = [
    ...publicFinances.functions2024.natures.map((item) => ({
      ...item,
      family: "Nature économique",
      description: `Dépenses publiques de nature « ${item.label} » ventilées par fonction COFOG.`,
      side: "in",
      editable: false,
    })),
    ...publicFinances.functions2024.functions.map((item) => ({
      ...item,
      kind: "expense",
      family: "Fonction COFOG",
      description: `Dépenses publiques consacrées à la fonction « ${item.label} » en ${publicFinances.functions2024.year}.`,
      side: "out",
      editable: false,
    })),
  ];
  const links = [];

  publicFinances.functions2024.natureByFunction.forEach((row) => {
    row.values.forEach((value, index) => {
      if (value <= 0) return;
      const nature = publicFinances.functions2024.natures[index];
      const fn = functionById.get(row.functionId);
      links.push({
        source: nature.id,
        target: fn.id,
        value,
        kind: nature.kind,
      });
    });
  });

  return finishGraph({
    view: "functions",
    defaultSelectedId: "f-protection-sociale",
    nodes,
    links,
    totals: {
      total: sum(publicFinances.functions2024.functions),
      year: publicFinances.functions2024.year,
      rounded: true,
    },
  });
}

function buildActorGraph() {
  const functionById = new Map(publicFinances.functions2024.functions.map((item) => [item.id, item]));
  const nodes = [
    ...publicFinances.functions2024.actors.map((item) => ({
      ...item,
      family: "Sous-secteur dépensier",
      description: `Dépenses consolidées portées par ${item.label} dans la ventilation fonctionnelle COFOG.`,
      side: "in",
      editable: false,
    })),
    ...publicFinances.functions2024.functions.map((item) => ({
      ...item,
      kind: "expense",
      family: "Fonction COFOG",
      description: `Dépenses publiques consacrées à la fonction « ${item.label} » en ${publicFinances.functions2024.year}.`,
      side: "out",
      editable: false,
    })),
  ];
  const links = [];

  publicFinances.functions2024.actorByFunction.forEach((row) => {
    row.values.forEach((value, index) => {
      if (value <= 0) return;
      const actor = publicFinances.functions2024.actors[index];
      const fn = functionById.get(row.functionId);
      links.push({
        source: actor.id,
        target: fn.id,
        value,
        kind: actor.kind,
      });
    });
  });

  return finishGraph({
    view: "actors",
    defaultSelectedId: "a-central",
    nodes,
    links,
    totals: {
      total: sum(publicFinances.functions2024.functions),
      central: 591,
      local: 322,
      social: 759,
      year: publicFinances.functions2024.year,
      rounded: true,
    },
  });
}

function finishGraph(graph) {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const outgoing = new Map();
  const incoming = new Map();

  graph.links.forEach((link) => {
    const sourceNode = nodeById.get(link.source);
    const targetNode = nodeById.get(link.target);
    if (!sourceNode || !targetNode) return;

    if (!outgoing.has(link.source)) outgoing.set(link.source, []);
    if (!incoming.has(link.target)) incoming.set(link.target, []);
    outgoing.get(link.source).push({ ...link, node: targetNode });
    incoming.get(link.target).push({ ...link, node: sourceNode });
  });

  graph.nodes.forEach((node) => {
    const inTotal = sum(incoming.get(node.id) || []);
    const outTotal = sum(outgoing.get(node.id) || []);
    if (!Number.isFinite(node.value)) {
      node.value = Math.max(inTotal, outTotal);
      node.baseValue = node.value;
    }
  });

  return {
    ...graph,
    nodeById,
    outgoing,
    incoming,
  };
}

function renderTitles(graph) {
  const titles = {
    overview: {
      title: "Synthèse des administrations publiques",
      subtitle: "Ressources, dépenses et besoin de financement consolidés en 2025.",
    },
    functions: {
      title: "Annexe COFOG : dépenses par fonction",
      subtitle: "Ventilation Insee 2024 par finalité : protection sociale, santé, enseignement, défense, etc.",
    },
    actors: {
      title: "Annexe COFOG : qui porte les dépenses ?",
      subtitle: "Ventilation Insee 2024 par sous-secteur : central, local, sécurité sociale.",
    },
  };

  document.querySelector("#chartTitle").textContent = titles[graph.view].title;
  document.querySelector("#chartSubtitle").textContent = titles[graph.view].subtitle;
}

function renderSummary(graph) {
  const summary = document.querySelector("#summary");
  const scenarioClass = state.scenario ? "" : "muted";

  if (graph.view === "overview") {
    const deficitDelta = graph.totals.financingNeed - graph.totals.baseFinancingNeed;
    summary.innerHTML = `
      ${summaryCard("Ressources publiques", graph.totals.resourceTotal, graph.totals.resourceTotal - graph.totals.baseResourceTotal)}
      ${summaryCard("Dépenses publiques", graph.totals.expenseTotal, graph.totals.expenseTotal - graph.totals.baseExpenseTotal)}
      ${summaryCard("Besoin de financement", graph.totals.financingNeed, deficitDelta, deficitDelta <= 0 ? "good" : "bad")}
      <div class="mini-card ${scenarioClass}">
        <span>Périmètre</span>
        <strong>APU S13</strong>
        <em>${state.scenario ? "Après scénario local" : "Comptes nationaux 2025"}</em>
      </div>
    `;
    return;
  }

  if (graph.view === "functions") {
    summary.innerHTML = `
      ${summaryCard("Dépenses COFOG", graph.totals.total, 0)}
      ${summaryCard("Protection sociale", 693, 0)}
      ${summaryCard("Santé", 261, 0)}
      <div class="mini-card muted">
        <span>Statut</span>
        <strong>Annexe</strong>
        <em>COFOG 2024, arrondi au Md€</em>
      </div>
    `;
    return;
  }

  summary.innerHTML = `
    ${summaryCard("Administration centrale", graph.totals.central, 0)}
    ${summaryCard("Administrations locales", graph.totals.local, 0)}
    ${summaryCard("Sécurité sociale", graph.totals.social, 0)}
    <div class="mini-card muted">
      <span>Total COFOG</span>
      <strong>${formatEuro(graph.totals.total)}</strong>
      <em>Annexe 2024, arrondie</em>
    </div>
  `;
}

function summaryCard(label, value, delta, tone = "neutral") {
  const showDelta = state.scenario && Math.abs(delta) >= 0.05;
  const deltaLabel = showDelta ? `${delta > 0 ? "+" : ""}${formatEuro(delta)}` : "référence";
  return `
    <div class="mini-card ${tone}">
      <span>${label}</span>
      <strong>${formatEuro(value)}</strong>
      <em>${deltaLabel}</em>
    </div>
  `;
}

function renderSankey(graph) {
  const svg = d3.select("#sankey");
  svg.selectAll("*").remove();

  const width = graph.view === "overview" ? 1540 : 1320;
  const height = graph.view === "overview" ? 820 : 760;
  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const prepared = {
    nodes: graph.nodes.map((node) => ({ ...node })),
    links: graph.links
      .filter((link) => link.value > 0)
      .map((link) => ({
        ...link,
        value: Math.max(0, link.value),
      })),
  };

  const layout = sankey()
    .nodeId((node) => node.id)
    .nodeAlign((node) => {
      if (graph.view === "overview" && Number.isFinite(node.layer)) return node.layer;
      if (graph.view === "overview") {
        if (node.id === graph.rootId) return 2;
        return node.side === "in" ? 0 : 4;
      }
      return node.side === "in" ? 0 : 1;
    })
    .nodeWidth(18)
    .nodePadding(graph.view === "overview" ? 12 : 20)
    .nodeSort(null)
    .extent([
      [285, 24],
      [width - 360, height - 34],
    ]);

  const { nodes, links } = layout(prepared);

  const defs = svg.append("defs");
  links.forEach((link, index) => {
    const gradient = defs
      .append("linearGradient")
      .attr("id", `flow-${index}`)
      .attr("gradientUnits", "userSpaceOnUse")
      .attr("x1", link.source.x1)
      .attr("x2", link.target.x0);
    gradient.append("stop").attr("offset", "0%").attr("stop-color", colorFor(link.source.kind));
    gradient.append("stop").attr("offset", "100%").attr("stop-color", colorFor(link.target.kind));
  });

  svg
    .append("g")
    .attr("fill", "none")
    .selectAll("path")
    .data(links)
    .join("path")
    .attr("class", "link")
    .attr("d", sankeyLinkHorizontal())
    .attr("stroke", (_, index) => `url(#flow-${index})`)
    .attr("stroke-width", (link) => Math.max(1, link.width))
    .append("title")
    .text((link) => `${link.source.label} → ${link.target.label}\n${formatEuro(link.value)}`);

  const node = svg
    .append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .attr("class", (d) => `node ${d.id === state.selectedId ? "selected" : ""}`)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("aria-label", (d) => `${d.label}, ${formatEuro(d.value)}`)
    .on("click", (_, d) => {
      state.selectedId = d.id;
      render();
    })
    .on("keydown", (event, d) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        state.selectedId = d.id;
        render();
      }
    });

  node
    .append("rect")
    .attr("x", (d) => d.x0)
    .attr("y", (d) => d.y0)
    .attr("height", (d) => Math.max(3, d.y1 - d.y0))
    .attr("width", (d) => d.x1 - d.x0)
    .attr("rx", 4)
    .attr("fill", (d) => colorFor(d.kind));

  node.append("title").text((d) => `${d.label}\n${formatEuro(d.value)}`);

  svg
    .append("g")
    .attr("class", "labels")
    .selectAll("text")
    .data(nodes)
    .join("text")
    .attr("x", (d) => (labelOnLeft(d, graph) ? d.x0 - 10 : d.x1 + 10))
    .attr("y", (d) => (d.y0 + d.y1) / 2)
    .attr("dy", "0.35em")
    .attr("text-anchor", (d) => (labelOnLeft(d, graph) ? "end" : "start"))
    .attr("class", (d) => (d.id === state.selectedId ? "selected-label" : ""))
    .text((d) => `${truncate(d.label, graph.view === "overview" ? 34 : 44)} · ${formatEuro(d.value)}`);
}

function renderDetail(graph) {
  const node = graph.nodeById.get(state.selectedId) || graph.nodeById.get(graph.defaultSelectedId);
  const detail = document.querySelector("#detail");
  const baseValue = Number.isFinite(node.baseValue) ? node.baseValue : node.value;
  const delta = node.value - baseValue;
  const editable = state.scenario && graph.view === "overview" && node.editable && !node.derived;
  const children = detailChildren(node, graph);
  const subsectorDetails = graph.view === "actors" ? actorSubsectorDetails(node) : [];

  detail.innerHTML = `
    <p class="eyebrow">${node.family || labelForKind(node.kind)}</p>
    <h2>${node.label}</h2>
    <div class="big-amount">${formatEuro(node.value)}</div>
    ${
      state.scenario && graph.view === "overview" && Number.isFinite(delta)
        ? `<p class="delta ${delta < 0 ? "good" : delta > 0 ? "bad" : ""}">${delta > 0 ? "+" : ""}${formatEuro(delta)} vs avant</p>`
        : ""
    }
    <p>${node.description || ""}</p>
    ${editable ? editControl(node) : scenarioHint(graph, node)}
    ${children.length ? compositionList(children, node.value, "Composition") : ""}
    ${subsectorDetails.length ? compositionList(subsectorDetails, sum(subsectorDetails), "Soldes 2025 par sous-secteur") : ""}
    ${graph.totals.rounded ? `<p class="note">${publicFinances.functions2024.note}</p>` : ""}
    ${node.derived ? `<p class="note">Montant recalculé automatiquement pour équilibrer le scénario.</p>` : ""}
    <div class="source-box">
      <strong>Source principale</strong>
      <a href="${sourceForGraph(graph).url}" target="_blank" rel="noreferrer">${sourceForGraph(graph).label}</a>
    </div>
  `;

  detail.querySelectorAll("[data-select-node]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedId = button.dataset.selectNode;
      render();
    });
  });

  detail.querySelector("#applyScenario")?.addEventListener("click", () => {
    const input = detail.querySelector("#scenarioValue");
    const value = Number(input.value);
    if (Number.isFinite(value) && value >= 0) {
      state.overrides[node.id] = value;
      saveScenario();
      render();
    }
  });

  detail.querySelector("#resetNode")?.addEventListener("click", () => {
    delete state.overrides[node.id];
    saveScenario();
    render();
  });
}

function detailChildren(node, graph) {
  if (node.id === "resources-root") {
    return (graph.incoming.get(node.id) || [])
      .map((link) => ({
        id: link.node.id,
        label: link.node.label,
        value: link.value,
        kind: link.node.kind,
        family: link.node.family,
      }))
      .sort((a, b) => d3.descending(Math.abs(a.value), Math.abs(b.value)));
  }

  if (node.id === "apu-root") {
    return (graph.outgoing.get(node.id) || []).map((link) => ({
      id: link.node.id,
      label: link.node.label,
      value: link.value,
      kind: link.node.kind,
      family: link.node.family,
    }));
  }

  if (node.detailItems?.length) {
    return node.detailItems.map((item) => ({
      ...item,
      value: Number(item.value),
      baseValue: Number(item.baseValue ?? item.value),
    }));
  }

  const outgoing = graph.outgoing.get(node.id) || [];
  const incoming = graph.incoming.get(node.id) || [];
  const links = outgoing.length ? outgoing : incoming;
  return links
    .map((link) => ({
      id: link.node.id,
      label: link.node.label,
      value: link.value,
      kind: link.node.kind,
      family: link.node.family,
    }))
    .sort((a, b) => d3.descending(Math.abs(a.value), Math.abs(b.value)));
}

function compositionList(items, total, title) {
  const rows = items
    .filter((item) => Number.isFinite(item.value) && item.value !== 0)
    .sort((a, b) => d3.descending(Math.abs(a.value), Math.abs(b.value)))
    .map((item) => {
      const pct = total !== 0 ? item.value / total : 0;
      const isSelectable = item.id;
      const content = `
        <span>${item.label}</span>
        <strong>${formatEuro(item.value)}</strong>
        <em>${formatPct(pct)}</em>
      `;
      return isSelectable
        ? `<button class="composition-row" type="button" data-select-node="${item.id}">${content}</button>`
        : `<div class="composition-row static">${content}</div>`;
    })
    .join("");

  return `
    <div class="composition">
      <h3>${title}</h3>
      ${rows}
    </div>
  `;
}

function editControl(node) {
  return `
    <div class="edit-box">
      <label for="scenarioValue">Montant scénario (${publicFinances.meta.unit})</label>
      <div class="edit-line">
        <input id="scenarioValue" type="number" min="0" step="0.1" value="${roundForInput(node.value)}" />
        <button type="button" id="applyScenario">Appliquer</button>
      </div>
      <button class="text-button" type="button" id="resetNode">Revenir au montant Insee</button>
    </div>
  `;
}

function scenarioHint(graph, node) {
  if (!state.scenario || graph.view === "overview") return "";
  return `<p class="note">Le scénario modifiable est actif sur la synthèse 2025. Les vues COFOG 2024 servent pour l'analyse fine des fonctions et acteurs.</p>`;
}

function actorSubsectorDetails(node) {
  if (node.id !== "a-central") return [];
  return publicFinances.subsectors2025
    .filter((item) => item.id === "s-etat" || item.id === "s-odac")
    .map((item) => ({
      label: `${item.label} : solde recettes - dépenses`,
      value: item.revenues - item.expenses,
    }));
}

function exportScenario() {
  const payload = {
    base: publicFinances.meta.id,
    generatedAt: new Date().toISOString(),
    unit: publicFinances.meta.unit,
    overrides: state.overrides,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "scenario-flux-publics-france.json";
  link.click();
  URL.revokeObjectURL(url);
}

function withScenarioValue(item) {
  const override = state.scenario ? state.overrides[item.id] : undefined;
  return {
    ...item,
    baseValue: item.value,
    value: Number.isFinite(Number(override)) ? Number(override) : item.value,
  };
}

function sourceForGraph(graph) {
  if (graph.view === "overview") return publicFinances.sources[0];
  return publicFinances.sources[3];
}

function defaultSelectionForMode(mode) {
  return {
    overview: "apu-root",
    functions: "f-protection-sociale",
    actors: "a-central",
  }[mode];
}

function sum(items) {
  return d3.sum(items, (item) => Number(item.value) || 0);
}

function formatEuro(value) {
  if (!Number.isFinite(value)) return "n.c.";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const digits = abs >= 100 ? 1 : abs >= 10 ? 1 : 2;
  return `${sign}${new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(abs)} Md€`;
}

function roundForInput(value) {
  return Math.round(value * 10) / 10;
}

function formatPct(value) {
  return new Intl.NumberFormat("fr-FR", {
    style: "percent",
    minimumFractionDigits: Math.abs(value) < 0.01 && value !== 0 ? 1 : 0,
    maximumFractionDigits: 1,
  }).format(value);
}

function truncate(text, maxLength) {
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function colorFor(kind) {
  return (
    {
      tax: "#286fc7",
      revenue: "#329d8f",
      finance: "#c26a21",
      transfer: "#c73535",
      expense: "#c73535",
      investment: "#8b5cf6",
      social: "#d94673",
      local: "#4f7f28",
      central: "#203449",
      surplus: "#1f8f55",
    }[kind] || "#597089"
  );
}

function labelForKind(kind) {
  return (
    {
      tax: "Prélèvements",
      revenue: "Ressources",
      finance: "Financement",
      transfer: "Transferts",
      expense: "Dépenses",
      investment: "Investissement",
      social: "Protection sociale",
      local: "Administrations locales",
      central: "Administration centrale",
      surplus: "Solde",
    }[kind] || "Flux"
  );
}

function labelOnLeft(node, graph) {
  if (graph.view === "overview") return node.side === "in";
  return node.side === "in";
}

function loadScenario() {
  try {
    return JSON.parse(localStorage.getItem(scenarioStorageKey) || "{}");
  } catch {
    return {};
  }
}

function saveScenario() {
  localStorage.setItem(scenarioStorageKey, JSON.stringify(state.overrides));
}
