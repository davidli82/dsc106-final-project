const pathways = [
  { id: "SSP1-2.6", className: "low", label: "Low emissions", dash: null },
  { id: "SSP2-4.5", className: "middle", label: "Intermediate emissions", dash: "7 4" },
  { id: "SSP5-8.5", className: "high", label: "High emissions", dash: "2 4" },
];
const chart = document.querySelector("#chart");
const decade = document.querySelector("#decade");
const thresholdOptions = document.querySelector(".threshold");
const formatPeriod = (period) => period.replace("-", "–");

function summarize(rows) {
  const decades = [...new Set(rows.map((row) => row.period))].sort();
  const byPathway = d3.group(rows, (row) => row.pathway, (row) => row.period);
  const series = pathways.map((pathway) => ({
    ...pathway,
    values: decades.map((period) => {
      const models = byPathway.get(pathway.id)?.get(period) ?? [];
      const temperatures = models.map((row) => row.warming);
      if (models.length !== 40 || new Set(models.map((row) => row.model)).size !== 40) {
        throw new Error(`Expected 40 distinct models for ${pathway.id}, ${period}`);
      }
      return { period, temperatures, median: d3.median(temperatures) };
    }),
  }));
  if (decades.length !== 8) {
    throw new Error("Expected eight decades of model data");
  }
  return { decades, series };
}

function drawChart(width, decades, series, selected, threshold, onSelectDecade) {
  const compact = width < 540;
  const height = compact ? 255 : 285;
  const left = 36;
  const right = width - 84;
  const top = 16;
  const bottom = height - 47;
  const x = d3.scalePoint(decades, [left + 8, right]);
  const y = d3.scaleLinear([0, 6], [bottom, top]);
  const selectedX = x(selected);
  const bandLeft = Math.max(left, selectedX - x.step() * 0.3);
  const bandRight = Math.min(right, selectedX + x.step() * 0.3);
  const svg = d3.select(chart).selectAll("svg").data([null]).join("svg");
  svg.attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img")
    .attr("aria-labelledby", "chart-title chart-description");
  svg.selectAll("*").remove();
  svg.append("title").attr("id", "chart-title").text("Median warming across three climate pathways");
  svg.append("desc").attr("id", "chart-description")
    .text(`The pathways separate over eight decades. The shaded column marks ${formatPeriod(selected)}, and the dashed horizontal line marks ${threshold}°C.`);

  svg.append("rect").attr("class", "selected-band")
    .attr("x", bandLeft).attr("y", top)
    .attr("width", bandRight - bandLeft).attr("height", bottom - top);
  svg.append("g").attr("class", "grid").attr("transform", `translate(${left},0)`)
    .call(d3.axisLeft(y).tickValues(d3.range(0, 7)).tickSize(left - right).tickFormat(""))
    .call((group) => group.select(".domain").remove());
  svg.append("g").attr("class", "axis").attr("transform", `translate(${left},0)`)
    .call(d3.axisLeft(y).tickValues(d3.range(0, 7)).tickFormat((value) => `${value}°C`).tickSize(0).tickPadding(7))
    .call((group) => group.select(".domain").remove());

  const ticks = compact ? [decades[0], decades[3], decades.at(-1)] : decades;
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${bottom})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat((period) => period.slice(-4))
      .tickSize(5).tickPadding(7));
  svg.append("text").attr("x", (left + right) / 2).attr("y", height - 6)
    .attr("text-anchor", "middle").text("End year of decade");
  svg.append("line").attr("class", "selected-line")
    .attr("x1", selectedX).attr("x2", selectedX).attr("y1", top).attr("y2", bottom);
  svg.append("line").attr("class", "threshold-line")
    .attr("x1", left).attr("x2", right).attr("y1", y(threshold)).attr("y2", y(threshold));
  svg.append("text").attr("class", "threshold-label")
    .attr("x", left + 6).attr("y", y(threshold) - 6)
    .text(`${threshold}°C threshold`);

  const line = d3.line().x((point) => x(point.period)).y((point) => y(point.median));
  const paths = svg.selectAll(".pathway").data(series).join("g").attr("class", "pathway")
    .style("color", (pathway) => `var(--${pathway.className})`);
  paths.append("path").attr("fill", "none").attr("stroke", "currentColor")
    .attr("stroke-width", 2.7).attr("stroke-linecap", "round")
    .attr("stroke-dasharray", (pathway) => pathway.dash)
    .attr("d", (pathway) => line(pathway.values));
  paths.append("circle").attr("cx", selectedX)
    .attr("cy", (pathway) => y(pathway.values.find((point) => point.period === selected).median))
    .attr("r", 4).attr("fill", "currentColor").attr("stroke", "white").attr("stroke-width", 1);
  paths.append("text").attr("class", "direct-label").attr("x", right + 8)
    .attr("y", (pathway) => y(pathway.values.at(-1).median)).attr("dy", ".32em")
    .style("fill", "currentColor").text((pathway) => pathway.id);

  const stepWidth = x.step() || (right - left);
  svg.selectAll(".chart-hit").data(decades).join("rect").attr("class", "chart-hit")
    .attr("x", (period, index) => (index === 0 ? left : x(period) - stepWidth / 2))
    .attr("y", top)
    .attr("width", (period, index) => {
      const start = index === 0 ? left : x(period) - stepWidth / 2;
      const end = index === decades.length - 1 ? right + 24 : x(period) + stepWidth / 2;
      return Math.max(0, end - start);
    })
    .attr("height", bottom - top + 24)
    .on("click", (_, period) => onSelectDecade(decades.indexOf(period)));
}

function updateResults(series, periodIndex, threshold) {
  const formatMedian = d3.format(".1f");
  const results = series.map((pathway) => {
    const { temperatures, median } = pathway.values[periodIndex];
    return {
      ...pathway,
      median: formatMedian(median),
      count: temperatures.filter((value) => value >= threshold).length,
      total: temperatures.length,
    };
  });
  const cards = d3.select("#results").selectAll(".result-card")
    .data(results, (result) => result.id).join(
      (enter) => {
        const card = enter.append("div").attr("class", (result) => `result-card ${result.className}`);
        card.append("h4").text((result) => result.label + " (" + result.id + ")");
        const count = card.append("p").attr("class", "result-count");
        count.append("span").attr("class", "result-value");
        count.append("span").attr("class", "result-total");
        card.append("p").attr("class", "result-median");
        return card;
      },
    );
  cards.select(".result-value").text((result) => result.count);
  cards.select(".result-total").text((result) => ` of ${result.total}`);
  cards.select(".result-median").text((result) => `${result.median}°C median`);
  return results;
}

function startStory(rows, decades) {
  const story = document.querySelector("#story");
  const strips = document.querySelector("#model-strips");
  const inspect = document.querySelector("#story-inspect");
  const steps = [...story.querySelectorAll("[data-decade]")];
  const byPeriod = d3.group(rows, row => row.period, row => row.pathway);
  const byPeriodModel = d3.group(rows, row => row.period, row => row.model);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const svg = d3.select(strips).append("svg").attr("role", "img");
  story.hidden = false;

  const cutoffs = [2, 4];
  const cutoffLines = svg.append("g").attr("class", "story-cutoffs").attr("aria-hidden", "true")
    .selectAll("line").data(cutoffs).join("line").attr("y1", 26).attr("y2", 204);
  const plot = svg.append("g");
  const axis = svg.append("g");
  const guides = plot.append("g").attr("aria-hidden", "true");
  const annotations = plot.append("g").attr("class", "story-annotations").attr("aria-hidden", "true");
  const groups = plot.selectAll(".story-pathway").data(pathways).join("g").attr("class", "story-pathway");
  groups.append("line").attr("stroke", "var(--border)");
  groups.append("text").text(pathway => pathway.label);
  let active = -1;
  let activePeriod = decades[0];
  let lastWidth = 0;
  let hoveredModel = null;
  let pinnedModel = null;
  const defaultInspect = "Hover or tap any dot to trace one model across all three pathways.";

  function updateInspection() {
    const selectedModel = hoveredModel ?? pinnedModel;
    strips.classList.toggle("is-inspecting", Boolean(selectedModel));
    const allDots = plot.selectAll("circle");
    allDots.classed("is-selected", d => d.model === selectedModel);
    if (selectedModel) {
      allDots.filter(d => d.model === selectedModel).raise();
      const entries = byPeriodModel.get(activePeriod)?.get(selectedModel) ?? [];
      const byPath = new Map(entries.map(d => [d.pathway, d.warming]));
      const low = byPath.get("SSP1-2.6")?.toFixed(2);
      const mid = byPath.get("SSP2-4.5")?.toFixed(2);
      const high = byPath.get("SSP5-8.5")?.toFixed(2);
      inspect.textContent = `${selectedModel} (${formatPeriod(activePeriod)}): Low ${low}°C · Intermediate ${mid}°C · High ${high}°C`;
    } else {
      inspect.textContent = defaultInspect;
    }
  }

  story.querySelector(".story-figure").addEventListener("click", (event) => {
    if (!event.target.closest(".story-dot") && (pinnedModel || hoveredModel)) {
      pinnedModel = null;
      hoveredModel = null;
      updateInspection();
    }
  });
  strips.addEventListener("pointerleave", () => {
    if (hoveredModel) {
      hoveredModel = null;
      updateInspection();
    }
  });

  function render() {
    const mobile = matchMedia("(max-width: 44rem)").matches;
    const figure = story.querySelector("figure").getBoundingClientRect();
    const trigger = mobile && innerHeight > 490
      ? Math.min(innerHeight - 80, Math.max(0, figure.bottom) + 120) : innerHeight * 0.54;
    let next = 0;
    steps.forEach((step, i) => {
      if (step.getBoundingClientRect().top <= trigger) next = i;
    });
    const width = strips.clientWidth;
    if (!width || (next === active && lastWidth === width)) return;
    const animate = active >= 0 && width === lastWidth && !reducedMotion.matches;
    active = next;
    lastWidth = width;
    const period = decades[Number(steps[next].dataset.decade)];
    activePeriod = period;
    document.querySelector("#story-period").textContent = formatPeriod(period);
    steps.forEach((step, i) => step.classList.toggle("current", i === next));
    svg.attr("viewBox", `0 0 ${width} 232`)
      .attr("aria-label", `Warming by emissions pathway in ${formatPeriod(period)}. Cutoff lines mark 2°C and 4°C. ${steps[next].querySelector("p").textContent}`);
    const x = d3.scaleLinear([0, 8], [16, width - 16]);
    cutoffLines.attr("x1", x).attr("x2", x);
    axis.attr("transform", "translate(0,204)").call(
      d3.axisBottom(x).offset(0).tickValues([0, 2, 4, 6, 8]).tickFormat(value => `${value}°C`)
    );
    axis.selectAll(".tick").classed("story-cutoff-tick", value => cutoffs.includes(value));
    const snapshot = byPeriod.get(period);
    const lowMax = d3.max(snapshot.get(pathways[0].id), d => d.warming);
    const highMin = d3.min(snapshot.get(pathways[2].id), d => d.warming);
    const boundaries = next < 2 ? [] : [...new Set([lowMax, highMin])];
    guides.selectAll("line").data(boundaries).join("line")
      .attr("x1", x).attr("x2", x).attr("y1", 26).attr("y2", 194)
      .attr("stroke", "#648078").attr("stroke-dasharray", "2 4");
    const noteData = next === 2
      ? [{ x: x(lowMax), text: `${lowMax.toFixed(2)}°C` }]
      : next === 3
        ? [{ x: (x(lowMax) + x(highMin)) / 2, text: `${(highMin - lowMax).toFixed(2)}°C gap` }]
        : [];
    annotations.selectAll("text").data(noteData).join("text")
      .attr("x", d => d.x).attr("y", 18).attr("text-anchor", "middle")
      .text(d => d.text);
    groups.each(function(pathway, index) {
      const group = d3.select(this);
      const middle = 50 + index * 62;
      group.select("text").attr("x", 0).attr("y", middle - 26);
      group.select("line").attr("x1", x(0)).attr("x2", x(8)).attr("y1", middle).attr("y2", middle);
      const models = d3.sort(byPeriod.get(period).get(pathway.id), d => d.warming, d => d.model);
      const extremeModel = index === 0 ? models.at(-1)?.model : index === 2 ? models[0]?.model : null;
      const marked = d => next >= 2 && d.model === extremeModel;
      const radius = width < 380 ? 2 : 2.7;
      // Stack nearby temperatures vertically while preserving their exact x positions.
      const placed = [];
      for (const model of models) {
        const cx = x(model.warming);
        const dotRadius = marked(model) ? 4.5 : radius;
        let lane = 0;
        let cy = middle;
        while (placed.some(dot => Math.hypot(cx - dot.cx, cy - dot.cy) < dotRadius + dot.r + 0.5)) {
          lane++;
          cy = middle + Math.ceil(lane / 2) * (lane % 2 ? -1 : 1) * (radius * 2 + 0.6);
        }
        placed.push({ ...model, cx, cy, r: dotRadius });
      }
      const dots = group.selectAll("circle").data(placed, d => d.model).join("circle")
        .attr("class", d => marked(d) ? "story-dot is-marked" : "story-dot")
        .attr("tabindex", 0)
        .attr("aria-label", d => `${d.model}, ${pathway.label}, ${d.warming.toFixed(2)}°C`)
        .attr("fill", `var(--${pathway.className})`)
        .attr("r", d => d.r)
        .on("pointerenter", (_, d) => {
          hoveredModel = d.model;
          updateInspection();
        })
        .on("focus", (_, d) => {
          hoveredModel = d.model;
          updateInspection();
        })
        .on("blur", () => {
          hoveredModel = null;
          updateInspection();
        })
        .on("click", (event, d) => {
          event.stopPropagation();
          pinnedModel = pinnedModel === d.model ? null : d.model;
          updateInspection();
        });
      dots.filter(marked).raise();
      dots.interrupt();
      const moving = animate ? dots.transition().duration(650).ease(d3.easeCubicInOut) : dots;
      moving.attr("cx", d => d.cx).attr("cy", d => d.cy);
    });
    updateInspection();
  }

  render();
  window.addEventListener("scroll", render, { passive: true });
  window.addEventListener("resize", render);
  new ResizeObserver(render).observe(strips);
}

async function start() {
  const status = document.querySelector("#load-status");
  const explorer = document.querySelector("#explorer");
  try {
    const rows = await d3.csv("./warming.csv", (row) => ({
      model: row.model,
      pathway: row.pathway,
      period: row.period,
      warming: row.warming_c.trim() === "" ? NaN : Number(row.warming_c),
    }));
    if (rows.some((row) => !Number.isFinite(row.warming))) {
      throw new Error("Missing or invalid warming value");
    }
    const { decades, series } = summarize(rows);
    const periodLabel = document.querySelector("#period-label");
    const thresholdLabel = document.querySelector("#threshold-label");
    const summary = document.querySelector("#summary");
    let selectedPeriod;
    let threshold;

    function selectDecade(index) {
      decade.value = index;
      update();
    }

    function renderChart() {
      const width = chart.clientWidth;
      if (width > 0) drawChart(width, decades, series, selectedPeriod, threshold, selectDecade);
    }

    function update() {
      const index = decade.valueAsNumber;
      selectedPeriod = decades[index];
      threshold = Number(thresholdOptions.querySelector("input:checked").value);
      const label = formatPeriod(selectedPeriod);
      periodLabel.value = label;
      decade.setAttribute("aria-valuetext", label);
      thresholdLabel.textContent = `${threshold}°C`;
      const results = updateResults(series, index, threshold);
      const counts = results.map((result) => `${result.id}, ${result.count} of ${result.total}`);
      summary.textContent = `${label}. Models averaging at least ${threshold}°C. ${counts.join(". ")}.`;
      renderChart();
    }

    startStory(rows, decades);
    explorer.hidden = false;
    update();
    status.hidden = true;
    decade.addEventListener("input", update);
    thresholdOptions.addEventListener("change", update);
    new ResizeObserver(renderChart).observe(chart);
  } catch (error) {
    explorer.hidden = true;
    status.textContent = "The interactive chart could not load. Refresh the page to retry.";
    console.error(error);
  }
}

function renderHeatPictograms() {
  for (const row of document.querySelectorAll(".heat-row")) {
    const frequency = Number(row.querySelector(".heat-value").textContent);
    const icons = row.querySelector(".heat-icons");
    for (let year = 0; year < 10; year++) {
      const sun = document.createElement("span");
      const fill = Math.max(0, Math.min(1, frequency - year));
      sun.style.setProperty("--fill", `${Math.round(fill * 100)}%`);
      icons.append(sun);
    }
  }
}

renderHeatPictograms();
start();
