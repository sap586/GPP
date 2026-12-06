"use strict";

const canvas = document.getElementById("designCanvas");
const context = canvas.getContext("2d");
const nameInput = document.getElementById("productName");
const hostSelect = document.getElementById("placementHost");
const inspector = document.getElementById("inspector");
const componentSizePanel = document.getElementById("componentSize");
const statusBar = document.getElementById("status");

let product = {
    version: 1,
    name: "Untitled Product",
    board: { width: 35, height: 18 },
    component: { width: 1, height: 1, length: 1 },
    selectivePlacement: {
        enabled: false,
        bufferLocations: [false, false, false],
        patchCategories: [],
        interposerCategories: [],
        avoidingPriorities: []
    },
    circuits: [],
    placements: [],
    matrixTray: {
        enabled: false,
        rows: 5,
        columns: 5,
        startCorner: "top-left",
        serpentine: true
    }
};
let activeTool = "select";
let selected = { type: "board", id: "board" };
let drag = null;
let view = { width: 0, height: 0, scale: 1, left: 0, top: 0 };
let editingCategoryType = "patch";
let categoryDraft = [];
let categoryEditorMode = "modern";
let selectedCategoryId = null;
let selectedCategoryIds = { patch: null, interposer: null };
let automaticPrioritySelections = { patch: null, interposer: null };
let categoryCreationStarts = { patch: null, interposer: null };
let categoryDraftByType = null;
let lotData = null;
const categoryColors = ["#7d8da5", "#b4c85a", "#7dacc8", "#c78c66", "#a58bc7", "#65b99c"];

function defaultSelectivePlacement()
{
    return {
        enabled: false,
        bufferLocations: [false, false, false],
        patchCategories: [],
        interposerCategories: [],
        avoidingPriorities: []
    };
}

function ensureSelectivePlacement()
{
    if(!product.selectivePlacement)
    {
        product.selectivePlacement = defaultSelectivePlacement();
    }
    product.selectivePlacement.bufferLocations = [0, 1, 2].map((index) =>
        Boolean(product.selectivePlacement.bufferLocations?.[index])
    );
    product.selectivePlacement.patchCategories ||= [];
    product.selectivePlacement.interposerCategories ||= [];
    product.selectivePlacement.avoidingPriorities ||= [];
}

function setStatus(message, kind)
{
    statusBar.textContent = message;
    statusBar.className = kind || "";
}

function makeId(prefix)
{
    return prefix + "-" + Date.now().toString(36) + "-" +
        Math.random().toString(36).slice(2, 8);
}

function selectedItem()
{
    if(!selected)
    {
        return null;
    }
    if(selected.type === "board")
    {
        return product.board;
    }
    const items = selected.type === "circuit"
        ? product.circuits
        : product.placements;
    return items.find((item) => item.id === selected.id) || null;
}

function getCircuit(id)
{
    return product.circuits.find((circuit) => circuit.id === id) || null;
}

function boardBounds()
{
    const width = product.board.width;
    const height = product.board.height;
    const margin = 52;
    const scale = Math.max(
        0.05,
        Math.min(
            (view.width - margin * 2) / width,
            (view.height - margin * 2) / height
        )
    );
    const pixelWidth = width * scale;
    const pixelHeight = height * scale;
    return {
        left: (view.width - pixelWidth) / 2,
        top: (view.height - pixelHeight) / 2,
        width: pixelWidth,
        height: pixelHeight,
        scale
    };
}

function boardToScreen(x, y)
{
    const bounds = boardBounds();
    return {
        x: bounds.left + x * bounds.scale,
        y: bounds.top + (product.board.height - y) * bounds.scale
    };
}

function screenToBoard(x, y)
{
    const bounds = boardBounds();
    return {
        x: (x - bounds.left) / bounds.scale,
        y: product.board.height - (y - bounds.top) / bounds.scale
    };
}

function placementPosition(placement)
{
    const circuit = placement.circuitId ? getCircuit(placement.circuitId) : null;
    return {
        x: placement.x + (circuit ? circuit.x : 0),
        y: placement.y + (circuit ? circuit.y : 0)
    };
}

function draw()
{
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;
    if(canvas.width !== Math.round(rect.width * pixelRatio) ||
       canvas.height !== Math.round(rect.height * pixelRatio))
    {
        canvas.width = Math.round(rect.width * pixelRatio);
        canvas.height = Math.round(rect.height * pixelRatio);
    }
    view.width = rect.width;
    view.height = rect.height;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, view.width, view.height);
    context.fillStyle = "#191c21";
    context.fillRect(0, 0, view.width, view.height);

    const bounds = boardBounds();
    view.scale = bounds.scale;
    view.left = bounds.left;
    view.top = bounds.top;

    context.fillStyle = "#245742";
    context.fillRect(bounds.left, bounds.top, bounds.width, bounds.height);
    context.strokeStyle = "#67d0a1";
    context.lineWidth = 2;
    context.strokeRect(bounds.left, bounds.top, bounds.width, bounds.height);

    const gridStep = bounds.scale >= 8 ? 1 : bounds.scale >= 2 ? 5 : 10;
    context.strokeStyle = "rgba(220,255,235,0.12)";
    context.lineWidth = 1;
    context.beginPath();
    for(let x = 0; x <= product.board.width; x += gridStep)
    {
        const px = bounds.left + x * bounds.scale;
        context.moveTo(px, bounds.top);
        context.lineTo(px, bounds.top + bounds.height);
    }
    for(let y = 0; y <= product.board.height; y += gridStep)
    {
        const py = bounds.top + bounds.height - y * bounds.scale;
        context.moveTo(bounds.left, py);
        context.lineTo(bounds.left + bounds.width, py);
    }
    context.stroke();

    context.fillStyle = "#e9f4ed";
    context.font = "12px Arial";
    context.fillText("(0, 0)", bounds.left + 5, bounds.top + bounds.height - 6);
    context.fillStyle = "#c8d3df";
    context.fillText(
        product.board.width + " × " + product.board.height,
        bounds.left + 6,
        bounds.top - 10
    );

    for(const circuit of product.circuits)
    {
        const topLeft = boardToScreen(circuit.x, circuit.y + circuit.height);
        const width = circuit.width * bounds.scale;
        const height = circuit.height * bounds.scale;
        context.fillStyle = "rgba(163, 126, 230, 0.45)";
        context.fillRect(topLeft.x, topLeft.y, width, height);
        context.strokeStyle = "#c2a8ff";
        context.lineWidth = 1.5;
        context.strokeRect(topLeft.x, topLeft.y, width, height);
        context.fillStyle = "#fff";
        context.font = "12px Arial";
        context.fillText(circuit.name, topLeft.x + 5, topLeft.y + 15);
        if(selected && selected.type === "circuit" && selected.id === circuit.id)
        {
            drawSelection(topLeft.x, topLeft.y, width, height);
        }
    }

    for(const placement of product.placements)
    {
        const position = placementPosition(placement);
        const point = boardToScreen(position.x, position.y);
        const isSelected = selected && selected.type === "placement" &&
            selected.id === placement.id;
        context.beginPath();
        context.arc(point.x, point.y, isSelected ? 7 : 5, 0, Math.PI * 2);
        context.fillStyle = isSelected ? "#fff08a" : "#ffd45c";
        context.fill();
        context.strokeStyle = "#4a3510";
        context.lineWidth = 1;
        context.stroke();
        context.beginPath();
        context.moveTo(point.x - 9, point.y);
        context.lineTo(point.x + 9, point.y);
        context.moveTo(point.x, point.y - 9);
        context.lineTo(point.x, point.y + 9);
        context.strokeStyle = "#ffe99c";
        context.stroke();
    }

    if(selected && selected.type === "board")
    {
        context.setLineDash([6, 4]);
        context.strokeStyle = "#ffffff";
        context.lineWidth = 1;
        context.strokeRect(bounds.left - 4, bounds.top - 4, bounds.width + 8, bounds.height + 8);
        context.setLineDash([]);
    }

    if(drag && (drag.kind === "draw-board" || drag.kind === "draw-circuit"))
    {
        context.setLineDash([5, 4]);
        context.strokeStyle = drag.kind === "draw-board" ? "#fff" : "#e2d4ff";
        context.lineWidth = 2;
        const left = Math.min(drag.start.x, drag.current.x);
        const top = Math.min(drag.start.y, drag.current.y);
        context.strokeRect(
            left,
            top,
            Math.abs(drag.current.x - drag.start.x),
            Math.abs(drag.current.y - drag.start.y)
        );
        context.setLineDash([]);
    }
}

function drawSelection(x, y, width, height)
{
    context.setLineDash([5, 3]);
    context.strokeStyle = "#fff";
    context.lineWidth = 2;
    context.strokeRect(x - 3, y - 3, width + 6, height + 6);
    context.setLineDash([]);
}

function containsPoint(point, x, y, width, height)
{
    return point.x >= x && point.x <= x + width &&
        point.y >= y && point.y <= y + height;
}

function hitTest(point)
{
    for(let i = product.placements.length - 1; i >= 0; i--)
    {
        const placement = product.placements[i];
        const absolute = placementPosition(placement);
        const screen = boardToScreen(absolute.x, absolute.y);
        if(Math.hypot(point.x - screen.x, point.y - screen.y) <= 11)
        {
            return { type: "placement", id: placement.id };
        }
    }
    for(let i = product.circuits.length - 1; i >= 0; i--)
    {
        const circuit = product.circuits[i];
        const topLeft = boardToScreen(circuit.x, circuit.y + circuit.height);
        if(containsPoint(
            point,
            topLeft.x,
            topLeft.y,
            circuit.width * view.scale,
            circuit.height * view.scale
        ))
        {
            return { type: "circuit", id: circuit.id };
        }
    }
    const bounds = boardBounds();
    if(containsPoint(point, bounds.left, bounds.top, bounds.width, bounds.height))
    {
        return { type: "board", id: "board" };
    }
    return null;
}

function renderList(container, type, items)
{
    container.replaceChildren();
    if(items.length === 0)
    {
        const empty = document.createElement("p");
        empty.textContent = "None";
        empty.style.cssText = "margin:0;color:#8f98a5;font-size:12px";
        container.appendChild(empty);
        return;
    }
    for(const item of items)
    {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = item.name ||
            (type === "placement" ? "Placement" : "Circuit");
        button.className = selected && selected.type === type &&
            selected.id === item.id ? "selected" : "";
        button.addEventListener("click", () =>
        {
            selected = { type, id: item.id };
            renderPanels();
        });
        container.appendChild(button);
    }
}

function makeField(labelText, value, type, onChange)
{
    const wrapper = document.createElement("div");
    wrapper.className = "field";
    const label = document.createElement("label");
    label.textContent = labelText;
    const input = document.createElement("input");
    input.type = type || "text";
    input.value = value;
    if(input.type === "number")
    {
        input.min = "0";
        input.step = "any";
    }
    label.appendChild(input);
    wrapper.appendChild(label);
    input.addEventListener("change", () =>
    {
        const nextValue = input.type === "number" ? Number(input.value) : input.value.trim();
        onChange(nextValue);
        renderPanels();
    });
    return wrapper;
}

function addCoordinatesFields(container, item)
{
    const row = document.createElement("div");
    row.className = "coordinates";
    row.appendChild(makeField("X", item.x, "number", (value) => { item.x = value; }));
    row.appendChild(makeField("Y", item.y, "number", (value) => { item.y = value; }));
    container.appendChild(row);
}

function updateHostSelect()
{
    const currentValue = hostSelect.value;
    hostSelect.replaceChildren();
    const boardOption = document.createElement("option");
    boardOption.value = "";
    boardOption.textContent = "Board";
    hostSelect.appendChild(boardOption);
    for(const circuit of product.circuits)
    {
        const option = document.createElement("option");
        option.value = circuit.id;
        option.textContent = circuit.name;
        hostSelect.appendChild(option);
    }
    hostSelect.value = product.circuits.some((circuit) => circuit.id === currentValue)
        ? currentValue
        : "";
}

function categoryCollection(type)
{
    return type === "patch"
        ? product.selectivePlacement.patchCategories
        : product.selectivePlacement.interposerCategories;
}

function nextCategoryId(type, categories)
{
    const prefix = type === "patch" ? "P" : "I";
    const largest = categories.reduce((max, category) =>
    {
        const match = new RegExp("^" + prefix + "(\\d+)$").exec(category.id);
        return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return prefix + (largest + 1);
}

function nextPriorityId(priorities)
{
    const largest = priorities.reduce((max, priority) =>
    {
        const match = /^AP(\d+)$/.exec(priority.id);
        return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return "AP" + (largest + 1);
}

function categoryLabel(category)
{
    return category.id + " [" + category.min + ", " + category.max + ")";
}

function categoryColor(categoryId)
{
    const match = /^[PI](\d+)$/.exec(categoryId);
    const index = match ? Number(match[1]) - 1 : 0;
    if(index < categoryColors.length)
    {
        return categoryColors[index];
    }
    const hue = (330 + (index - categoryColors.length) * 137.508) % 360;
    return "hsl(" + hue + " 48% 62%)";
}

function priorityPairExists(patchCategory, interposerCategory, exceptId)
{
    return product.selectivePlacement.avoidingPriorities.some((priority) =>
        priority.id !== exceptId &&
        (priority.patchCategory || null) === (patchCategory || null) &&
        (priority.interposerCategory || null) === (interposerCategory || null)
    );
}

function highlightAvoidingPriority(priorityId)
{
    const body = document.getElementById(categoryEditorMode === "modern"
        ? "visualAvoidingPriorityCards"
        : "avoidingPriorityRows");
    const row = Array.from(body.children).find((item) =>
        item.dataset.priorityId === priorityId
    );
    if(!row)
    {
        return;
    }
    row.classList.remove("priority-highlight");
    void row.offsetWidth;
    row.classList.add("priority-highlight");
    row.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function focusPriorityCategory(type, categoryId, priorityId)
{
    if(!categoryDraftByType ||
       !categoryDraftByType[type].some((category) => category.id === categoryId))
    {
        return;
    }
    selectedCategoryIds[type] = categoryId;
    renderModernCategoryDraft(type);
    const rows = document.getElementById(type + "VisualCategoryRows");
    const track = rows.querySelector(".range-track");
    if(track)
    {
        track.focus({ preventScroll: true });
        track.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    document.getElementById(type + "RangeSelectionStatus").textContent =
        categoryId + " selected from " + priorityId + ".";
}

function addAutomaticPriority(patchCategory, interposerCategory)
{
    const priorities = product.selectivePlacement.avoidingPriorities;
    const existing = priorities.find((priority) =>
        (priority.patchCategory || null) === (patchCategory || null) &&
        (priority.interposerCategory || null) === (interposerCategory || null)
    );
    if(existing)
    {
        document.getElementById("avoidingPriorityError").textContent =
            "That patch/interposer pair already exists.";
        automaticPrioritySelections = { patch: null, interposer: null };
        highlightAvoidingPriority(existing.id);
        return null;
    }

    const priority = {
        id: nextPriorityId(priorities),
        patchCategory,
        interposerCategory
    };
    priorities.push(priority);
    automaticPrioritySelections = { patch: null, interposer: null };
    renderAvoidingPriorities();
    return priority.id;
}

function addAutomaticPriorityForSelection(type, categoryId)
{
    const previousSelection = automaticPrioritySelections[type];
    automaticPrioritySelections[type] = categoryId;
    document.getElementById("avoidingPriorityError").textContent = "";

    for(const categoryType of ["patch", "interposer"])
    {
        const selectedId = automaticPrioritySelections[categoryType];
        if(selectedId && !categoryCollection(categoryType).some((category) => category.id === selectedId))
        {
            automaticPrioritySelections[categoryType] = null;
        }
    }

    const patchCategory = automaticPrioritySelections.patch;
    const interposerCategory = automaticPrioritySelections.interposer;
    if(patchCategory && interposerCategory)
    {
        return addAutomaticPriority(patchCategory, interposerCategory);
    }
    if(previousSelection === categoryId)
    {
        return addAutomaticPriority(
            type === "patch" ? categoryId : null,
            type === "interposer" ? categoryId : null
        );
    }
    return null;
}

function renderAvoidingPriorities()
{
    ensureSelectivePlacement();
    const body = document.getElementById("avoidingPriorityRows");
    body.replaceChildren();
    for(const priority of product.selectivePlacement.avoidingPriorities)
    {
        const row = document.createElement("tr");
        row.dataset.priorityId = priority.id;
        const idCell = document.createElement("td");
        idCell.textContent = priority.id;
        row.appendChild(idCell);

        for(const [key, type] of [
            ["patchCategory", "patch"],
            ["interposerCategory", "interposer"]
        ])
        {
            const cell = document.createElement("td");
            const select = document.createElement("select");
            select.className = "category-select";
            const uncategorized = document.createElement("option");
            uncategorized.value = "";
            uncategorized.textContent = "Uncategorized";
            select.appendChild(uncategorized);
            for(const category of categoryCollection(type))
            {
                const option = document.createElement("option");
                option.value = category.id;
                option.textContent = categoryLabel(category);
                select.appendChild(option);
            }
            select.value = priority[key] || "";
            select.addEventListener("change", () =>
            {
                const previousValue = priority[key] || null;
                const nextValue = select.value || null;
                const nextPatch = key === "patchCategory"
                    ? nextValue
                    : priority.patchCategory || null;
                const nextInterposer = key === "interposerCategory"
                    ? nextValue
                    : priority.interposerCategory || null;
                if(priorityPairExists(nextPatch, nextInterposer, priority.id))
                {
                    document.getElementById("avoidingPriorityError").textContent =
                        "That patch/interposer pair already exists.";
                    select.value = previousValue || "";
                    return;
                }
                priority[key] = nextValue;
                document.getElementById("avoidingPriorityError").textContent = "";
                renderAvoidingPriorities();
            });
            cell.appendChild(select);
            row.appendChild(cell);
        }

        const removeCell = document.createElement("td");
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "icon-button";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", "Remove " + priority.id);
        removeButton.addEventListener("click", () =>
        {
            product.selectivePlacement.avoidingPriorities =
                product.selectivePlacement.avoidingPriorities.filter((item) => item.id !== priority.id);
            renderAvoidingPriorities();
        });
        removeCell.appendChild(removeButton);
        row.appendChild(removeCell);
        body.appendChild(row);
    }
    renderVisualAvoidingPriorities();
}

function renderVisualAvoidingPriorities()
{
    const container = document.getElementById("visualAvoidingPriorityCards");
    container.replaceChildren();
    const priorities = product.selectivePlacement.avoidingPriorities;
    if(!priorities.length)
    {
        const emptyMessage = document.createElement("p");
        emptyMessage.className = "dialog-note";
        emptyMessage.textContent =
            "No Avoiding Priorities yet. Click one category on each bar to create an Avoiding Priority, or click one category twice to create one with the other side Uncategorized.";
        container.appendChild(emptyMessage);
        return;
    }

    for(const priority of priorities)
    {
        const card = document.createElement("div");
        card.className = "visual-priority-card";
        card.dataset.priorityId = priority.id;

        const id = document.createElement("span");
        id.className = "visual-priority-id";
        id.textContent = priority.id;
        card.appendChild(id);

        for(const [index, selection] of [
            { type: "patch", categoryId: priority.patchCategory },
            { type: "interposer", categoryId: priority.interposerCategory }
        ].entries())
        {
            if(index > 0)
            {
                const connector = document.createElement("span");
                connector.className = "visual-priority-connector";
                connector.textContent = "avoids";
                connector.setAttribute("aria-hidden", "true");
                card.appendChild(connector);
            }

            const category = categoryCollection(selection.type).find((item) =>
                item.id === selection.categoryId
            );
            if(!category)
            {
                const uncategorized = document.createElement("span");
                uncategorized.className = "visual-priority-uncategorized";
                uncategorized.textContent = "Uncategorized";
                card.appendChild(uncategorized);
                continue;
            }

            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "visual-priority-category";
            chip.textContent = categoryLabel(category);
            chip.style.backgroundColor = categoryColor(category.id);
            chip.title = "Highlight " + selection.type + " category " + category.id + " on its bar";
            chip.setAttribute("aria-label",
                priority.id + ": highlight " + selection.type + " " + categoryLabel(category));
            chip.addEventListener("click", () =>
            {
                focusPriorityCategory(selection.type, category.id, priority.id);
            });
            card.appendChild(chip);
        }

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "icon-button";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", "Remove " + priority.id);
        removeButton.addEventListener("click", () =>
        {
            product.selectivePlacement.avoidingPriorities =
                product.selectivePlacement.avoidingPriorities.filter((item) =>
                    item.id !== priority.id
                );
            renderAvoidingPriorities();
        });
        card.appendChild(removeButton);
        container.appendChild(card);
    }
}

function categoryRange(category)
{
    const minValue = category.min == null || String(category.min).trim() === ""
        ? -255
        : Number(category.min);
    const maxValue = category.max == null || String(category.max).trim() === ""
        ? 255
        : Number(category.max);
    const min = Number.isFinite(minValue) ? minValue : -255;
    const max = Number.isFinite(maxValue) ? maxValue : 255;
    return { min, max };
}

function categoryRangeLabel(category)
{
    const range = categoryRange(category);
    return "[" + range.min + ", " + range.max + ")";
}

function rangePosition(value)
{
    return ((value + 255) / 510) * 100;
}

function renderModernCategoryDraft(type)
{
    let draft = categoryDraftByType[type];
    let selectedId = selectedCategoryIds[type];
    let creationStart = categoryCreationStarts[type];
    const rows = document.getElementById(type + "VisualCategoryRows");
    const status = document.getElementById(type + "RangeSelectionStatus");
    rows.replaceChildren();
    if(!draft.some((category) => category.id === selectedId))
    {
        selectedId = draft[0]?.id || null;
        selectedCategoryIds[type] = selectedId;
    }

    const axis = document.createElement("div");
    axis.className = "range-axis";
    for(const [label, position] of [
        ["-255", 0],
        ["-128", 25],
        ["0", 50],
        ["128", 75],
        ["255", 100]
    ])
    {
        const tick = document.createElement("span");
        tick.textContent = label;
        tick.style.left = position + "%";
        axis.appendChild(tick);
    }
    const track = document.createElement("div");
    track.className = "range-track";
    track.tabIndex = 0;
    track.setAttribute("role", "group");
    track.setAttribute("aria-label", type + " category ranges from -255 to 255");
    const segmentNodes = new Map();
    for(const category of [...draft]
        .sort((a, b) => categoryRange(a).min - categoryRange(b).min))
    {
        const segment = document.createElement("div");
        segment.className = "range-segment";
        segment.style.backgroundColor = categoryColor(category.id);
        const label = document.createElement("span");
        label.className = "range-segment-label";
        label.textContent = category.id;
        label.setAttribute("aria-hidden", "true");
        segment.appendChild(label);
        track.appendChild(segment);
        segmentNodes.set(category.id, segment);
    }
    const preview = document.createElement("div");
    preview.className = "range-preview";
    preview.hidden = true;
    const previewLabel = document.createElement("span");
    previewLabel.className = "range-segment-label";
    preview.appendChild(previewLabel);
    const pendingMarker = document.createElement("span");
    pendingMarker.className = "range-pending-marker";
    pendingMarker.hidden = true;
    pendingMarker.setAttribute("aria-hidden", "true");
    const rangeText = document.createElement("output");
    rangeText.className = "visual-range-value";
    rangeText.setAttribute("aria-live", "polite");
    track.append(preview, pendingMarker);
    rows.append(axis, track, rangeText);

    const refreshSegments = () =>
    {
        for(const category of draft)
        {
            const segment = segmentNodes.get(category.id);
            if(!segment)
            {
                continue;
            }
            const range = categoryRange(category);
            const left = rangePosition(range.min);
            const right = rangePosition(range.max);
            segment.style.left = left + "%";
            segment.style.width = Math.max(0, right - left) + "%";
            segment.classList.toggle("is-selected", category.id === selectedId);
            segment.title = category.id + " " + categoryRangeLabel(category);
        }
        const selectedCategory = draft.find((category) => category.id === selectedId);
        rangeText.textContent = selectedCategory
            ? selectedCategory.id + " " + categoryRangeLabel(selectedCategory)
            : "Drag across the bar to create " + nextCategoryId(type, draft) + ".";
    };
    const updatePendingMarker = (value) =>
    {
        pendingMarker.hidden = value == null;
        if(value != null)
        {
            pendingMarker.style.left = rangePosition(value) + "%";
        }
    };
    const updatePreview = (first, second) =>
    {
        let min = Math.min(first, second);
        let max = Math.max(first, second);
        if(min === max)
        {
            if(max < 255)
            {
                max++;
            }
            else
            {
                min--;
            }
        }
        preview.style.left = rangePosition(min) + "%";
        preview.style.width = rangePosition(max) - rangePosition(min) + "%";
        previewLabel.textContent = nextCategoryId(type, draft);
        preview.hidden = false;
        rangeText.textContent = previewLabel.textContent + " [" + min + ", " + max + ")";
        return categoryRangeLabel({ min, max });
    };
    const pointAt = (event) =>
    {
        const bounds = track.getBoundingClientRect();
        return Math.max(-255, Math.min(255,
            Math.round(((event.clientX - bounds.left) / bounds.width) * 510 - 255)
        ));
    };
    const categoryAtPoint = (point) =>
        draft.find((category) =>
        {
            const range = categoryRange(category);
            return point >= range.min && point < range.max;
        }) || draft.find((category) => categoryRange(category).max === point);
    const findOverlap = (min, max, exceptId) =>
        draft.find((category) =>
        {
            if(category.id === exceptId)
            {
                return false;
            }
            const range = categoryRange(category);
            return min < range.max && range.min < max;
        });
    const normalizeRange = (first, second) =>
    {
        let min = Math.min(first, second);
        let max = Math.max(first, second);
        if(min === max)
        {
            if(max < 255)
            {
                max++;
            }
            else
            {
                min--;
            }
        }
        return { min, max };
    };
    const createCategory = (first, second) =>
    {
        creationStart = null;
        categoryCreationStarts[type] = null;
        const { min, max } = normalizeRange(first, second);
        const id = nextCategoryId(type, draft);
        const overlap = findOverlap(min, max);
        if(overlap)
        {
            refreshSegments();
            document.getElementById("categoryError").textContent =
                "That range overlaps " + overlap.id + ".";
            status.textContent = "Range not added: it overlaps " + overlap.id + ".";
            return;
        }
        draft.push({ id, min: String(min), max: String(max) });
        categoryDraftByType[type] = draft;
        selectedId = id;
        selectedCategoryIds[type] = id;
        document.getElementById("categoryError").textContent = "";
        if(!persistModernCategories())
        {
            draft.pop();
            categoryDraftByType[type] = draft;
            selectedId = null;
            selectedCategoryIds[type] = null;
            refreshSegments();
            return;
        }
        renderModernCategoryDraft(type);
        status.textContent = id + " created: " + categoryRangeLabel(draft[draft.length - 1]);
    };
    const setExistingRange = (category, min, max) =>
    {
        category.min = String(min);
        category.max = String(max);
        refreshSegments();
    };
    const validateEditedRange = (category, originalRange) =>
    {
        const range = categoryRange(category);
        const overlap = findOverlap(range.min, range.max, category.id);
        if(overlap)
        {
            category.min = String(originalRange.min);
            category.max = String(originalRange.max);
            refreshSegments();
            document.getElementById("categoryError").textContent =
                category.id + " overlaps " + overlap.id + ".";
            status.textContent = "Range unchanged: it would overlap " + overlap.id + ".";
            return false;
        }
        document.getElementById("categoryError").textContent = "";
        status.textContent = category.id + " range: " + categoryRangeLabel(category);
        return true;
    };
    const removeCategory = (category) =>
    {
        const previousDraft = draft;
        draft = draft.filter((item) => item.id !== category.id);
        categoryDraftByType[type] = draft;
        selectedId = draft[0]?.id || null;
        selectedCategoryIds[type] = selectedId;
        creationStart = null;
        categoryCreationStarts[type] = null;
        document.getElementById("categoryError").textContent = "";
        if(!persistModernCategories())
        {
            draft = previousDraft;
            categoryDraftByType[type] = draft;
            selectedId = category.id;
            selectedCategoryIds[type] = selectedId;
            refreshSegments();
            return false;
        }
        if(automaticPrioritySelections[type] === category.id)
        {
            automaticPrioritySelections[type] = null;
        }
        renderModernCategoryDraft(type);
        status.textContent = category.id + " removed.";
        return true;
    };
    let activePointer = null;
    track.addEventListener("contextmenu", (event) =>
    {
        const category = categoryAtPoint(pointAt(event));
        if(!category)
        {
            return;
        }
        event.preventDefault();
        selectedId = category.id;
        selectedCategoryIds[type] = selectedId;
        removeCategory(category);
    });
    track.addEventListener("pointerdown", (event) =>
    {
        if(event.button !== 0)
        {
            return;
        }
        event.preventDefault();
        const point = pointAt(event);
        const category = creationStart == null ? categoryAtPoint(point) : null;
        let mode = "create";
        let originalRange = null;
        if(category)
        {
            creationStart = null;
            categoryCreationStarts[type] = null;
            updatePendingMarker(null);
            selectedId = category.id;
            selectedCategoryIds[type] = selectedId;
            originalRange = categoryRange(category);
            const bounds = track.getBoundingClientRect();
            const edgeDistance = Math.max(2, (8 / bounds.width) * 510);
            mode = Math.abs(point - originalRange.min) <= edgeDistance
                ? "min"
                : Math.abs(point - originalRange.max) <= edgeDistance
                    ? "max"
                    : "move";
            refreshSegments();
        }
        else
        {
            selectedId = null;
            selectedCategoryIds[type] = null;
            refreshSegments();
        }
        activePointer = {
            mode,
            category,
            point: creationStart == null ? point : creationStart,
            gesturePoint: point,
            clientX: event.clientX,
            moved: false,
            originalRange
        };
        track.setPointerCapture(event.pointerId);
    });
    track.addEventListener("pointermove", (event) =>
    {
        if(!activePointer)
        {
            const point = pointAt(event);
            const category = categoryAtPoint(point);
            if(category)
            {
                const range = categoryRange(category);
                const edgeDistance = Math.max(2, (8 / track.getBoundingClientRect().width) * 510);
                track.style.cursor =
                    Math.abs(point - range.min) <= edgeDistance ||
                    Math.abs(point - range.max) <= edgeDistance
                        ? "ew-resize"
                        : "grab";
            }
            else
            {
                track.style.cursor = "crosshair";
            }
            return;
        }
        if(Math.abs(event.clientX - activePointer.clientX) > 3)
        {
            activePointer.moved = true;
        }
        if(!activePointer.moved)
        {
            return;
        }
        const point = pointAt(event);
        if(activePointer.mode === "create")
        {
            creationStart = null;
            categoryCreationStarts[type] = null;
            selectedId = null;
            selectedCategoryIds[type] = null;
            refreshSegments();
            updatePendingMarker(null);
            const previewRange = updatePreview(activePointer.point, point);
            status.textContent = previewLabel.textContent + " live selection: " + previewRange;
            return;
        }
        const { min, max } = activePointer.originalRange;
        const delta = point - activePointer.gesturePoint;
        if(activePointer.mode === "min")
        {
            setExistingRange(
                activePointer.category,
                Math.max(-255, Math.min(point, max - 1)),
                max
            );
        }
        else if(activePointer.mode === "max")
        {
            setExistingRange(
                activePointer.category,
                min,
                Math.max(min + 1, Math.min(255, point))
            );
        }
        else
        {
            let nextMin = min + delta;
            let nextMax = max + delta;
            if(nextMin < -255)
            {
                nextMax += -255 - nextMin;
                nextMin = -255;
            }
            if(nextMax > 255)
            {
                nextMin -= nextMax - 255;
                nextMax = 255;
            }
            setExistingRange(activePointer.category, nextMin, nextMax);
        }
        status.textContent = activePointer.category.id + " live range: " +
            categoryRangeLabel(activePointer.category);
    });
    track.addEventListener("pointerup", (event) =>
    {
        if(!activePointer)
        {
            return;
        }
        const pointer = activePointer;
        const point = pointAt(event);
        activePointer = null;
        if(pointer.mode === "create")
        {
            if(pointer.moved || creationStart != null)
            {
                createCategory(pointer.point, point);
                updatePendingMarker(null);
                preview.hidden = true;
            }
            else
            {
                creationStart = point;
                categoryCreationStarts[type] = point;
                updatePendingMarker(point);
                status.textContent = "Start set to " + point +
                    ". Click the end of the range, or drag across the bar to create " +
                    nextCategoryId(type, draft) + ".";
            }
            return;
        }
        selectedId = pointer.category.id;
        selectedCategoryIds[type] = selectedId;
        refreshSegments();
        if(pointer.moved)
        {
            if(validateEditedRange(pointer.category, pointer.originalRange))
            {
                persistModernCategories();
            }
        }
        else
        {
            const priorityId = addAutomaticPriorityForSelection(type, pointer.category.id);
            status.textContent = pointer.category.id + " selected: " +
                categoryRangeLabel(pointer.category) +
                ". Drag its edges to resize, drag its center to move, or press Delete to remove it.";
            if(priorityId)
            {
                status.textContent += " Avoiding Priority " + priorityId + " created.";
            }
        }
    });
    track.addEventListener("pointercancel", () =>
    {
        activePointer = null;
        preview.hidden = true;
    });
    track.addEventListener("keydown", (event) =>
    {
        const category = draft.find((item) => item.id === selectedId);
        if((event.key === "Delete" || event.key === "Backspace") && category)
        {
            event.preventDefault();
            removeCategory(category);
            return;
        }
        if((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || !category)
        {
            return;
        }
        event.preventDefault();
        const originalRange = categoryRange(category);
        const step = event.key === "ArrowRight" ? 1 : -1;
        if(event.shiftKey)
        {
            const minimumGap = Math.min(1, 255 - originalRange.min);
            setExistingRange(category, originalRange.min,
                Math.max(originalRange.min + minimumGap,
                    Math.min(255, originalRange.max + step)));
        }
        else
        {
            const width = originalRange.max - originalRange.min;
            const min = Math.max(-255, Math.min(255 - width, originalRange.min + step));
            setExistingRange(category, min, min + width);
        }
        if(validateEditedRange(category, originalRange))
        {
            persistModernCategories();
        }
    });
    if(creationStart != null)
    {
        updatePendingMarker(creationStart);
    }
    refreshSegments();
    if(!draft.length)
    {
        status.textContent = "Drag across the bar or click two points to create " +
            nextCategoryId(type, draft) + ".";
    }
}

function renderCategoryDraft()
{
    const body = document.getElementById("categoryRows");
    body.replaceChildren();
    for(const category of categoryDraft)
    {
        const row = document.createElement("tr");
        const name = document.createElement("td");
        name.textContent = category.id;
        row.appendChild(name);
        for(const key of ["min", "max"])
        {
            const cell = document.createElement("td");
            const input = document.createElement("input");
            input.className = "range-input";
            input.type = "number";
            input.min = "-255";
            input.max = "255";
            input.step = "any";
            input.value = category[key] ?? "";
            input.setAttribute("aria-label", category.id + " " + key);
            input.addEventListener("input", () =>
            {
                category[key] = input.value;
                const opposite = key === "min" ? "max" : "min";
                if(input.value.trim() !== "" &&
                   (category[opposite] == null || String(category[opposite]).trim() === ""))
                {
                    category[opposite] = opposite === "min" ? "-255" : "255";
                    const oppositeInput = key === "min"
                        ? row.querySelectorAll("input")[1]
                        : row.querySelectorAll("input")[0];
                    oppositeInput.value = category[opposite];
                }
                document.getElementById("numericCategoryError").textContent = "";
            });
            input.addEventListener("blur", () =>
            {
                if(input.value.trim() === "")
                {
                    const opposite = key === "min" ? "max" : "min";
                    if(category[opposite] !== "" && category[opposite] != null)
                    {
                        category[key] = key === "min" ? "-255" : "255";
                        input.value = category[key];
                    }
                }
            });
            cell.appendChild(input);
            row.appendChild(cell);
        }
        const removeCell = document.createElement("td");
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "icon-button";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", "Remove " + category.id);
        removeButton.addEventListener("click", () =>
        {
            categoryDraft = categoryDraft.filter((item) => item.id !== category.id);
            renderCategoryDraft();
        });
        removeCell.appendChild(removeButton);
        row.appendChild(removeCell);
        body.appendChild(row);
    }
}

function beginCategoryDraft()
{
    categoryDraftByType = {
        patch: product.selectivePlacement.patchCategories.map((category) => ({
            id: category.id,
            min: String(category.min),
            max: String(category.max)
        })),
        interposer: product.selectivePlacement.interposerCategories.map((category) => ({
            id: category.id,
            min: String(category.min),
            max: String(category.max)
        }))
    };
    selectedCategoryIds = {
        patch: categoryDraftByType.patch[0]?.id || null,
        interposer: categoryDraftByType.interposer[0]?.id || null
    };
    automaticPrioritySelections = { patch: null, interposer: null };
    categoryCreationStarts = { patch: null, interposer: null };
    document.getElementById("categoryError").textContent = "";
    document.getElementById("avoidingPriorityError").textContent = "";
    renderModernCategoryDraft("patch");
    renderModernCategoryDraft("interposer");
}

function renderCategoryView()
{
    const modernView = categoryEditorMode === "modern";
    document.getElementById("categoryLaunchers").hidden = modernView;
    document.getElementById("modernCategoryEditor").hidden = !modernView;
    document.getElementById("categoryViewToggle").textContent = modernView
        ? "Switch to regular view"
        : "Switch to visual bars";
    document.getElementById("addAvoidingPriority").hidden = modernView;
    document.getElementById("visualAvoidingPriorityCards").hidden = !modernView;
    document.getElementById("avoidingPrioritiesTableWrap").hidden = modernView;
}

function openCategoryDialog(type)
{
    editingCategoryType = type;
    categoryDraft = categoryCollection(type).map((category) => ({
        id: category.id,
        min: String(category.min),
        max: String(category.max)
    }));
    selectedCategoryId = categoryDraft[0]?.id || null;
    document.getElementById("categoryDialogTitle").textContent =
        type === "patch" ? "Patch Categories" : "Interposer Categories";
    document.getElementById("numericCategoryError").textContent = "";
    renderCategoryDraft();
    document.getElementById("categoryDialog").showModal();
}

function saveCategoryDraft()
{
    const normalized = [];
    for(const category of categoryDraft)
    {
        const min = category.min == null || String(category.min).trim() === ""
            ? -255
            : Number(category.min);
        const max = category.max == null || String(category.max).trim() === ""
            ? 255
            : Number(category.max);
        if(!Number.isFinite(min) || !Number.isFinite(max) ||
           min < -255 || min > 255 || max < -255 || max > 255 || min >= max)
        {
            document.getElementById("numericCategoryError").textContent =
                category.id + " needs Min < Max, with both values from -255 to 255.";
            return;
        }
        normalized.push({ id: category.id, min, max });
    }

    const sorted = [...normalized].sort((a, b) => a.min - b.min);
    for(let index = 1; index < sorted.length; index++)
    {
        if(sorted[index].min < sorted[index - 1].max)
        {
            document.getElementById("numericCategoryError").textContent =
                sorted[index].id + " overlaps " + sorted[index - 1].id + ".";
            return;
        }
    }

    const selective = product.selectivePlacement;
    const property = editingCategoryType === "patch"
        ? "patchCategories"
        : "interposerCategories";
    selective[property] = normalized;
    reconcileCategoryPriorities();
    document.getElementById("categoryDialog").close();
    renderAvoidingPriorities();
}

function persistModernCategories()
{
    const normalizedByType = {};
    for(const type of ["patch", "interposer"])
    {
        const normalized = [];
        for(const category of categoryDraftByType[type])
        {
            const min = category.min == null || String(category.min).trim() === ""
                ? -255
                : Number(category.min);
            const max = category.max == null || String(category.max).trim() === ""
                ? 255
                : Number(category.max);
            if(!Number.isFinite(min) || !Number.isFinite(max) ||
               min < -255 || min > 255 || max < -255 || max > 255 || min >= max)
            {
                document.getElementById("categoryError").textContent =
                    category.id + " needs Min < Max, with both values from -255 to 255.";
                document.getElementById(type + "RangeSelectionStatus").textContent =
                    "Fix " + category.id + "'s range before saving.";
                return false;
            }
            normalized.push({ id: category.id, min, max });
        }

        const sorted = [...normalized].sort((a, b) => a.min - b.min);
        let previousMax = -Infinity;
        let previousId = null;
        for(const category of sorted)
        {
            if(category.min < previousMax)
            {
                document.getElementById("categoryError").textContent =
                    category.id + " overlaps " + previousId + ".";
                document.getElementById(type + "RangeSelectionStatus").textContent =
                    "Resolve the overlap before saving.";
                return false;
            }
            if(category.max > previousMax)
            {
                previousMax = category.max;
                previousId = category.id;
            }
        }
        normalizedByType[type] = normalized;
    }

    const selective = product.selectivePlacement;
    selective.patchCategories = normalizedByType.patch;
    selective.interposerCategories = normalizedByType.interposer;
    reconcileCategoryPriorities();
    document.getElementById("categoryError").textContent = "";
    renderAvoidingPriorities();
    return true;
}

function reconcileCategoryPriorities()
{
    const selective = product.selectivePlacement;
    const validPatchIds = new Set(selective.patchCategories.map((category) => category.id));
    const validInterposerIds = new Set(selective.interposerCategories.map((category) => category.id));
    selective.avoidingPriorities = selective.avoidingPriorities.filter((priority) =>
    {
        if(priority.patchCategory && !validPatchIds.has(priority.patchCategory))
        {
            priority.patchCategory = null;
        }
        if(priority.interposerCategory && !validInterposerIds.has(priority.interposerCategory))
        {
            priority.interposerCategory = null;
        }
        return true;
    });
    const seenPairs = new Set();
    selective.avoidingPriorities = selective.avoidingPriorities.filter((priority) =>
    {
        const key = (priority.patchCategory || "") + "|" + (priority.interposerCategory || "");
        if(seenPairs.has(key))
        {
            return false;
        }
        seenPairs.add(key);
        return true;
    });
}

function renderPanels()
{
    nameInput.value = product.name;
    product.component = product.component || { width: 1, height: 1, length: 1 };
    ensureSelectivePlacement();
    document.getElementById("selectivePlacementEnabled").checked =
        product.selectivePlacement.enabled;
    for(let index = 0; index < 3; index++)
    {
        document.getElementById("bufferLocation" + (index + 1)).checked =
            product.selectivePlacement.bufferLocations[index];
    }
    renderAvoidingPriorities();
    const matrixTray = product.matrixTray || {
        enabled: false,
        rows: 5,
        columns: 5,
        startCorner: "top-left",
        serpentine: true
    };
    product.matrixTray = matrixTray;
    document.getElementById("matrixTrayEnabled").checked = matrixTray.enabled;
    document.getElementById("matrixTrayOptions").hidden = !matrixTray.enabled;
    document.getElementById("matrixTrayRows").value = matrixTray.rows;
    document.getElementById("matrixTrayColumns").value = matrixTray.columns;
    document.getElementById("matrixTrayCorner").value = matrixTray.startCorner;
    document.getElementById("matrixTraySerpentine").checked = matrixTray.serpentine;
    renderList(document.getElementById("boardList"), "board", [
        { id: "board", name: "Board (" + product.board.width + " × " + product.board.height + ")" }
    ]);
    renderList(document.getElementById("circuitList"), "circuit", product.circuits);
    renderList(document.getElementById("placementList"), "placement", product.placements);
    updateHostSelect();
    componentSizePanel.replaceChildren();
    const componentSizeLayout = document.createElement("div");
    componentSizeLayout.className = "component-size-layout";
    const componentDiagram = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg"
    );
    componentDiagram.classList.add("component-size-diagram");
    componentDiagram.setAttribute("viewBox", "0 0 100 110");
    componentDiagram.setAttribute("role", "group");
    componentDiagram.setAttribute(
        "aria-label",
        "Component dimension diagram: width, height, and length"
    );
    componentDiagram.innerHTML = `
        <defs>
            <marker id="componentDimensionArrow" markerWidth="5" markerHeight="5"
                refX="2.5" refY="2.5" orient="auto-start-reverse">
                <path d="M 0 0 L 5 2.5 L 0 5 z" fill="#e7bd63"></path>
            </marker>
        </defs>
        <polygon class="cube-face" points="27,27 55,12 83,27 55,43"></polygon>
        <polygon class="cube-face" points="27,27 55,43 55,78 27,62"></polygon>
        <polygon class="cube-face" points="55,43 83,27 83,62 55,78"></polygon>
        <line class="dimension-line" x1="30" y1="88" x2="53" y2="88"></line>
        <line class="dimension-line" x1="17" y1="29" x2="17" y2="60"></line>
        <line class="dimension-line" x1="62" y1="36" x2="80" y2="26"></line>
        <text class="dimension-label" x="42" y="101" data-dimension="width"
            role="button" tabindex="0" aria-label="Edit component width">W</text>
        <text class="dimension-label" x="10" y="47" data-dimension="height"
            role="button" tabindex="0" aria-label="Edit component height">H</text>
        <text class="dimension-label" x="78" y="16" data-dimension="length"
            role="button" tabindex="0" aria-label="Edit component length">L</text>
    `;
    componentSizeLayout.appendChild(componentDiagram);

    const componentDimensionFields = document.createElement("div");
    componentDimensionFields.className = "component-dimension-fields";
    const componentDimensions = [
        {
            key: "width",
            label: "Width (X)",
            value: product.component.width,
            update: (value) => { product.component.width = value; }
        },
        {
            key: "height",
            label: "Height (Y)",
            value: product.component.height,
            update: (value) => { product.component.height = value; }
        },
        {
            key: "length",
            label: "Length (Z)",
            value: product.component.length,
            update: (value) => { product.component.length = value; }
        }
    ];
    for(const dimension of componentDimensions)
    {
        const field = makeField(
            dimension.label,
            dimension.value,
            "number",
            dimension.update
        );
        const input = field.querySelector("input");
        input.id = "component" +
            dimension.key[0].toUpperCase() + dimension.key.slice(1) + "Input";
        input.setAttribute("aria-label", "Component " + dimension.label);
        componentDimensionFields.appendChild(field);
    }
    componentSizeLayout.appendChild(componentDimensionFields);
    const componentHint = document.createElement("p");
    componentHint.className = "component-size-hint";
    componentHint.textContent = "Applied to every placement, in the same units as the board.";
    componentSizeLayout.appendChild(componentHint);
    componentSizePanel.appendChild(componentSizeLayout);

    for(const label of componentDiagram.querySelectorAll("[data-dimension]"))
    {
        const focusInput = () =>
        {
            const input = document.getElementById(
                "component" +
                    label.getAttribute("data-dimension")[0].toUpperCase() +
                    label.getAttribute("data-dimension").slice(1) +
                    "Input"
            );
            input.focus();
        };
        label.addEventListener("click", focusInput);
        label.addEventListener("keydown", (event) =>
        {
            if(event.key === "Enter" || event.key === " ")
            {
                event.preventDefault();
                focusInput();
            }
        });
    }
    inspector.replaceChildren();

    const item = selectedItem();
    const deleteButton = document.getElementById("deleteButton");
    deleteButton.hidden = !selected || selected.type === "board";
    if(!item)
    {
        selected = { type: "board", id: "board" };
    }

    if(selected.type === "board")
    {
        inspector.appendChild(makeField(
            "Width",
            product.board.width,
            "number",
            (value) => { product.board.width = value; }
        ));
        inspector.appendChild(makeField(
            "Height",
            product.board.height,
            "number",
            (value) => { product.board.height = value; }
        ));
        const help = document.createElement("p");
        help.textContent = "The board origin (0, 0) is its bottom-left corner.";
        inspector.appendChild(help);
    }
    else if(selected.type === "circuit")
    {
        const circuit = selectedItem();
        inspector.appendChild(makeField("Name", circuit.name, "text", (value) => { circuit.name = value; }));
        addCoordinatesFields(inspector, circuit);
        inspector.appendChild(makeField("Width", circuit.width, "number", (value) => { circuit.width = value; }));
        inspector.appendChild(makeField("Height", circuit.height, "number", (value) => { circuit.height = value; }));
    }
    else if(selected.type === "placement")
    {
        const placement = selectedItem();
        const wrapper = document.createElement("div");
        wrapper.className = "field";
        const label = document.createElement("label");
        label.textContent = "Placed on";
        const select = document.createElement("select");
        const boardOption = document.createElement("option");
        boardOption.value = "";
        boardOption.textContent = "Board";
        select.appendChild(boardOption);
        for(const circuit of product.circuits)
        {
            const option = document.createElement("option");
            option.value = circuit.id;
            option.textContent = circuit.name;
            select.appendChild(option);
        }
        select.value = placement.circuitId || "";
        select.addEventListener("change", () =>
        {
            placement.circuitId = select.value || null;
            placement.x = 0;
            placement.y = 0;
            renderPanels();
        });
        label.appendChild(select);
        wrapper.appendChild(label);
        inspector.appendChild(wrapper);
        addCoordinatesFields(inspector, placement);
        const note = document.createElement("p");
        note.textContent = "Coordinates are relative to the selected board or circuit.";
        inspector.appendChild(note);
    }

    draw();
}

function pointerPosition(event)
{
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function pointInsideBoard(point)
{
    const boardPoint = screenToBoard(point.x, point.y);
    return boardPoint.x >= 0 && boardPoint.y >= 0 &&
        boardPoint.x <= product.board.width && boardPoint.y <= product.board.height;
}

canvas.addEventListener("pointerdown", (event) =>
{
    const point = pointerPosition(event);
    if(activeTool === "board")
    {
        drag = { kind: "draw-board", start: point, current: point };
        canvas.setPointerCapture(event.pointerId);
        draw();
        return;
    }
    if(activeTool === "circuit")
    {
        if(!pointInsideBoard(point))
        {
            setStatus("Draw circuits inside the board.", "error");
            return;
        }
        drag = { kind: "draw-circuit", start: point, current: point };
        canvas.setPointerCapture(event.pointerId);
        draw();
        return;
    }
    if(activeTool === "placement")
    {
        if(!pointInsideBoard(point))
        {
            setStatus("Add placements on the board or inside the selected circuit.", "error");
            return;
        }
        const boardPoint = screenToBoard(point.x, point.y);
        const circuitId = hostSelect.value || null;
        const circuit = circuitId ? getCircuit(circuitId) : null;
        if(circuit && !containsPoint(
            boardPoint,
            circuit.x,
            circuit.y,
            circuit.width,
            circuit.height
        ))
        {
            setStatus("The pointer must be inside the selected circuit.", "error");
            return;
        }
        const placement = {
            id: makeId("placement"),
            circuitId,
            x: boardPoint.x - (circuit ? circuit.x : 0),
            y: boardPoint.y - (circuit ? circuit.y : 0)
        };
        product.placements.push(placement);
        selected = { type: "placement", id: placement.id };
        renderPanels();
        setStatus("Placement added.", "success");
        return;
    }

    selected = hitTest(point);
    if(selected && selected.type !== "board")
    {
        drag = { kind: "move", start: point, last: point };
        canvas.setPointerCapture(event.pointerId);
    }
    renderPanels();
});

canvas.addEventListener("pointermove", (event) =>
{
    if(!drag)
    {
        return;
    }
    const point = pointerPosition(event);
    if(drag.kind === "draw-board" || drag.kind === "draw-circuit")
    {
        drag.current = point;
    }
    else if(drag.kind === "move")
    {
        const deltaX = (point.x - drag.last.x) / view.scale;
        const deltaY = -(point.y - drag.last.y) / view.scale;
        const item = selectedItem();
        if(item && selected.type === "circuit")
        {
            item.x = Math.min(
                Math.max(0, item.x + deltaX),
                Math.max(0, product.board.width - item.width)
            );
            item.y = Math.min(
                Math.max(0, item.y + deltaY),
                Math.max(0, product.board.height - item.height)
            );
        }
        else if(item && selected.type === "placement")
        {
            const circuit = item.circuitId ? getCircuit(item.circuitId) : null;
            const maxX = circuit ? circuit.width : product.board.width;
            const maxY = circuit ? circuit.height : product.board.height;
            item.x = Math.min(Math.max(0, item.x + deltaX), maxX);
            item.y = Math.min(Math.max(0, item.y + deltaY), maxY);
        }
        drag.last = point;
    }
    draw();
});

canvas.addEventListener("pointerup", (event) =>
{
    if(!drag)
    {
        return;
    }
    const finished = drag;
    const end = pointerPosition(event);
    drag = null;
    if(finished.kind === "draw-board")
    {
        const width = Math.abs(end.x - finished.start.x) / view.scale;
        const height = Math.abs(end.y - finished.start.y) / view.scale;
        if(width < 1 || height < 1)
        {
            setStatus("Board must be at least 1 × 1 unit.", "error");
        }
        else
        {
            product.board = { width, height };
            selected = { type: "board", id: "board" };
            renderPanels();
            setStatus("Board created. Coordinates start at its bottom-left corner.", "success");
        }
        return;
    }
    if(finished.kind === "draw-circuit")
    {
        const start = screenToBoard(finished.start.x, finished.start.y);
        const finish = screenToBoard(end.x, end.y);
        const left = Math.max(0, Math.min(start.x, finish.x));
        const bottom = Math.max(0, Math.min(start.y, finish.y));
        const right = Math.min(product.board.width, Math.max(start.x, finish.x));
        const top = Math.min(product.board.height, Math.max(start.y, finish.y));
        const width = right - left;
        const height = top - bottom;
        if(width < 0.1 || height < 0.1)
        {
            setStatus("Circuit must have a non-zero width and height.", "error");
        }
        else
        {
            const circuit = {
                id: makeId("circuit"),
                name: "Circuit " + (product.circuits.length + 1),
                x: left,
                y: bottom,
                width,
                height
            };
            product.circuits.push(circuit);
            selected = { type: "circuit", id: circuit.id };
            renderPanels();
            setStatus("Circuit added.", "success");
        }
        return;
    }
    renderPanels();
});

document.querySelectorAll("[data-tool]").forEach((button) =>
{
    button.addEventListener("click", () =>
    {
        activeTool = button.dataset.tool;
        document.querySelectorAll("[data-tool]").forEach((tool) =>
            tool.classList.toggle("active", tool === button)
        );
        canvas.style.cursor = activeTool === "select" ? "default" : "crosshair";
    });
});

nameInput.addEventListener("change", () =>
{
    product.name = nameInput.value.trim() || "Untitled Product";
    nameInput.value = product.name;
});

document.getElementById("deleteButton").addEventListener("click", () =>
{
    if(!selected || selected.type === "board")
    {
        return;
    }
    if(selected.type === "circuit")
    {
        const deletedCircuit = getCircuit(selected.id);
        product.circuits = product.circuits.filter((item) => item.id !== selected.id);
        for(const placement of product.placements)
        {
            if(placement.circuitId === selected.id)
            {
                placement.circuitId = null;
                placement.x += deletedCircuit.x;
                placement.y += deletedCircuit.y;
            }
        }
    }
    else
    {
        product.placements = product.placements.filter((item) => item.id !== selected.id);
    }
    selected = { type: "board", id: "board" };
    renderPanels();
});

document.getElementById("matrixTrayEnabled").addEventListener("change", (event) =>
{
    product.matrixTray.enabled = event.target.checked;
    document.getElementById("matrixTrayOptions").hidden = !event.target.checked;
});

document.getElementById("matrixTrayRows").addEventListener("change", (event) =>
{
    product.matrixTray.rows = Number(event.target.value);
});

document.getElementById("matrixTrayColumns").addEventListener("change", (event) =>
{
    product.matrixTray.columns = Number(event.target.value);
});

document.getElementById("matrixTrayCorner").addEventListener("change", (event) =>
{
    product.matrixTray.startCorner = event.target.value;
});

document.getElementById("matrixTraySerpentine").addEventListener("change", (event) =>
{
    product.matrixTray.serpentine = event.target.checked;
});

document.getElementById("selectivePlacementButton").addEventListener("click", () =>
{
    ensureSelectivePlacement();
    beginCategoryDraft();
    renderCategoryView();
    renderPanels();
    document.getElementById("selectivePlacementDialog").showModal();
});

document.getElementById("selectivePlacementEnabled").addEventListener("change", (event) =>
{
    product.selectivePlacement.enabled = event.target.checked;
});

for(let index = 0; index < 3; index++)
{
    document.getElementById("bufferLocation" + (index + 1)).addEventListener("change", (event) =>
    {
        product.selectivePlacement.bufferLocations[index] = event.target.checked;
    });
}

document.getElementById("editPatchCategories").addEventListener("click", () =>
{
    openCategoryDialog("patch");
});

document.getElementById("editInterposerCategories").addEventListener("click", () =>
{
    openCategoryDialog("interposer");
});

document.getElementById("addCategory").addEventListener("click", () =>
{
    const category = {
        id: nextCategoryId(editingCategoryType, categoryDraft),
        min: "",
        max: ""
    };
    categoryDraft.push(category);
    selectedCategoryId = category.id;
    document.getElementById("numericCategoryError").textContent = "";
    renderCategoryDraft();
});

document.getElementById("categoryViewToggle").addEventListener("click", () =>
{
    categoryEditorMode = categoryEditorMode === "modern" ? "regular" : "modern";
    if(categoryEditorMode === "modern")
    {
        beginCategoryDraft();
    }
    renderCategoryView();
});

document.getElementById("saveCategories").addEventListener("click", saveCategoryDraft);
document.getElementById("cancelCategories").addEventListener("click", () =>
{
    document.getElementById("categoryDialog").close();
});

document.getElementById("addAvoidingPriority").addEventListener("click", () =>
{
    if(priorityPairExists(null, null))
    {
        document.getElementById("avoidingPriorityError").textContent =
            "An Uncategorized / Uncategorized row already exists.";
        return;
    }
    const priorities = product.selectivePlacement.avoidingPriorities;
    priorities.push({
        id: nextPriorityId(priorities),
        patchCategory: null,
        interposerCategory: null
    });
    document.getElementById("avoidingPriorityError").textContent = "";
    renderAvoidingPriorities();
});

document.querySelectorAll("[data-close-dialog]").forEach((button) =>
{
    button.addEventListener("click", () =>
    {
        document.getElementById(button.dataset.closeDialog).close();
    });
});

function validateCategoryRanges(categories, prefix)
{
    if(!Array.isArray(categories))
    {
        return false;
    }
    const ids = new Set();
    for(const category of categories)
    {
        if(!category || typeof category.id !== "string" ||
           !new RegExp("^" + prefix + "\\d+$").test(category.id) ||
           ids.has(category.id) || !Number.isFinite(category.min) ||
           !Number.isFinite(category.max) || category.min < -255 ||
           category.max > 255 || category.min >= category.max)
        {
            return false;
        }
        ids.add(category.id);
    }
    const sorted = [...categories].sort((a, b) => a.min - b.min);
    for(let index = 1; index < sorted.length; index++)
    {
        if(sorted[index].min < sorted[index - 1].max)
        {
            return false;
        }
    }
    return true;
}

function validateSelectivePlacement(config)
{
    if(config == null)
    {
        return true;
    }
    if(typeof config !== "object" || typeof config.enabled !== "boolean" ||
       !Array.isArray(config.bufferLocations) || config.bufferLocations.length !== 3 ||
       !config.bufferLocations.every((enabled) => typeof enabled === "boolean") ||
       !validateCategoryRanges(config.patchCategories, "P") ||
       !validateCategoryRanges(config.interposerCategories, "I") ||
       !Array.isArray(config.avoidingPriorities))
    {
        return false;
    }

    const patchIds = new Set(config.patchCategories.map((category) => category.id));
    const interposerIds = new Set(config.interposerCategories.map((category) => category.id));
    const priorityIds = new Set();
    const pairs = new Set();
    for(const priority of config.avoidingPriorities)
    {
        if(!priority || typeof priority.id !== "string" ||
           !/^AP\d+$/.test(priority.id) || priorityIds.has(priority.id) ||
           (priority.patchCategory != null && !patchIds.has(priority.patchCategory)) ||
           (priority.interposerCategory != null && !interposerIds.has(priority.interposerCategory)))
        {
            return false;
        }
        const key = (priority.patchCategory || "") + "|" + (priority.interposerCategory || "");
        if(pairs.has(key))
        {
            return false;
        }
        priorityIds.add(priority.id);
        pairs.add(key);
    }
    return true;
}

function validateProduct(candidate)
{
    if(!candidate || candidate.version !== 1)
    {
        return "Unsupported product file. Expected product format version 1.";
    }
    if(typeof candidate.name !== "string" || !candidate.name.trim())
    {
        return "Product name is required.";
    }
    if(!candidate.board || !Number.isFinite(candidate.board.width) ||
       !Number.isFinite(candidate.board.height) ||
       candidate.board.width <= 0 || candidate.board.height <= 0)
    {
        return "A board with a positive width and height is required.";
    }
    if(candidate.component && (
        ![candidate.component.width, candidate.component.height, candidate.component.length].every(Number.isFinite) ||
        candidate.component.width <= 0 ||
        candidate.component.height <= 0 ||
        candidate.component.length <= 0
    ))
    {
        return "Component width, height, and length must be positive numbers.";
    }
    if(!Array.isArray(candidate.circuits) || !Array.isArray(candidate.placements))
    {
        return "Product circuits and placements must be lists.";
    }
    if(candidate.matrixTray)
    {
        const tray = candidate.matrixTray;
        if(typeof tray.enabled !== "boolean" ||
           !Number.isInteger(tray.rows) || tray.rows < 1 || tray.rows > 50 ||
           !Number.isInteger(tray.columns) || tray.columns < 1 || tray.columns > 50 ||
           !["top-left", "top-right", "bottom-left", "bottom-right"].includes(tray.startCorner) ||
           typeof tray.serpentine !== "boolean")
        {
            return "Matrix tray settings need valid dimensions, a start corner, and a serpentine setting.";
        }
    }
    if(!validateSelectivePlacement(candidate.selectivePlacement))
    {
        return "Selective placement settings contain invalid categories or avoiding priorities.";
    }

    const ids = new Set();
    for(const circuit of candidate.circuits)
    {
        if(!circuit || typeof circuit.id !== "string" || !circuit.id ||
           ids.has(circuit.id))
        {
            return "Each circuit needs a unique ID.";
        }
        ids.add(circuit.id);
        if(typeof circuit.name !== "string" || !circuit.name.trim() ||
           ![circuit.x, circuit.y, circuit.width, circuit.height].every(Number.isFinite) ||
           circuit.width <= 0 || circuit.height <= 0 ||
           circuit.x < 0 || circuit.y < 0 ||
           circuit.x + circuit.width > candidate.board.width ||
           circuit.y + circuit.height > candidate.board.height)
        {
            return "Circuit locations and sizes must fit inside the board.";
        }
    }
    for(const placement of candidate.placements)
    {
        if(!placement || typeof placement.id !== "string" || !placement.id ||
           ids.has(placement.id))
        {
            return "Each placement needs a unique ID.";
        }
        ids.add(placement.id);
        if(!Number.isFinite(placement.x) || !Number.isFinite(placement.y) ||
           placement.x < 0 || placement.y < 0)
        {
            return "Placement coordinates must be non-negative numbers.";
        }
        if(placement.circuitId)
        {
            const circuit = candidate.circuits.find((item) => item.id === placement.circuitId);
            if(!circuit || placement.x > circuit.width || placement.y > circuit.height)
            {
                return "Circuit-based placements must be inside their circuit.";
            }
        }
        else if(placement.x > candidate.board.width || placement.y > candidate.board.height)
        {
            return "Board-based placements must be inside the board.";
        }
    }
    return "";
}

function getValidatedProduct()
{
    product.name = nameInput.value.trim() || "Untitled Product";
    const error = validateProduct(product);
    if(error)
    {
        setStatus(error, "error");
        return null;
    }
    return JSON.parse(JSON.stringify(product));
}

document.getElementById("compileButton").addEventListener("click", () =>
{
    if(getValidatedProduct())
    {
        setStatus("Product is valid and ready to use.", "success");
    }
});

document.getElementById("downloadButton").addEventListener("click", () =>
{
    const data = getValidatedProduct();
    if(!data)
    {
        return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (data.name.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "product") + ".json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("Product JSON downloaded.", "success");
});

document.getElementById("uploadFile").addEventListener("change", async (event) =>
{
    const file = event.target.files[0];
    event.target.value = "";
    if(!file)
    {
        return;
    }
    try
    {
        const imported = JSON.parse(await file.text());
        const error = validateProduct(imported);
        if(error)
        {
            setStatus("Could not load product: " + error, "error");
            return;
        }
        product = JSON.parse(JSON.stringify(imported));
        selected = { type: "board", id: "board" };
        renderPanels();
        setStatus("Product uploaded and ready to edit.", "success");
    }
    catch(error)
    {
        setStatus("Could not read product JSON: " + error.message, "error");
    }
});

let pendingMachineProduct = null;

function applyEditorProduct(data, selectiveCount)
{
    if(typeof window.applyProductToMachine !== "function")
    {
        setStatus("The machine is not ready to apply this product.", "error");
        return false;
    }
    const result = window.applyProductToMachine(data, selectiveCount);
    setStatus(result.message, result.success ? "success" : "error");
    if(result.success)
    {
        document.getElementById("productEditorDialog").close();
        if(
            data.selectivePlacement?.enabled &&
            (typeof window.hasMachineLots !== "function" || !window.hasMachineLots())
        )
        {
            window.alert("lots are not loaded");
        }
        window.focus();
    }
    return result.success;
}

document.getElementById("applyButton").addEventListener("click", () =>
{
    const data = getValidatedProduct();
    if(!data)
    {
        return;
    }
    if(typeof window.applyProductToMachine !== "function")
    {
        setStatus("The machine is not ready to apply this product.", "error");
        return;
    }
    pendingMachineProduct = data;
    document.getElementById("selectiveProductionCountInput").value = "";
    document.getElementById("selectiveProductionCountError").textContent = "";
    document.getElementById("selectiveProductionCountDialog").showModal();
    document.getElementById("selectiveProductionCountInput").focus();
});

const selectiveCountDialog = document.getElementById("selectiveProductionCountDialog");
const selectiveCountInput = document.getElementById("selectiveProductionCountInput");
selectiveCountDialog.addEventListener("cancel", () =>
{
    pendingMachineProduct = null;
});

document.getElementById("cancelSelectiveProductionCount").addEventListener("click", () =>
{
    pendingMachineProduct = null;
    selectiveCountDialog.close();
});

document.getElementById("confirmSelectiveProductionCount").addEventListener("click", () =>
{
    const count = selectiveCountInput.valueAsNumber;
    if(!Number.isSafeInteger(count) || count < 1)
    {
        document.getElementById("selectiveProductionCountError").textContent =
            "Enter a positive whole number of components.";
        selectiveCountInput.focus();
        return;
    }
    if(!pendingMachineProduct)
    {
        selectiveCountDialog.close();
        setStatus("No product is waiting to be applied.", "error");
        return;
    }

    const data = pendingMachineProduct;
    pendingMachineProduct = null;
    selectiveCountDialog.close();
    applyEditorProduct(data, count);
});

window.openProductEditor = (initialProduct) =>
{
    const error = validateProduct(initialProduct);
    if(error)
    {
        setStatus("Could not load current product: " + error, "error");
        return;
    }

    product = JSON.parse(JSON.stringify(initialProduct));
    selected = { type: "board", id: "board" };
    renderPanels();
    setStatus("Current machine product loaded.", "success");
    const editorDialog = document.getElementById("productEditorDialog");
    if(!editorDialog.open)
    {
        editorDialog.showModal();
    }
};

document.getElementById("closeButton").addEventListener("click", () =>
{
    document.getElementById("productEditorDialog").close();
});

function validateLot(candidate)
{
    if(
        !candidate ||
        candidate.version !== 1 ||
        !Array.isArray(candidate.patches) ||
        !Array.isArray(candidate.interposers) ||
        (candidate.patches.length === 0 && candidate.interposers.length === 0)
    )
    {
        return "Lot JSON must contain version 1 and patch/interposer arrays.";
    }
    for(const part of [...candidate.patches, ...candidate.interposers])
    {
        if(!part || !Number.isInteger(part.dff) || part.dff < -255 || part.dff > 255)
        {
            return "Each lot item must have an integer DFF value from -255 to 255.";
        }
    }
    return "";
}

function setLotStatus(message, isError)
{
    document.getElementById("lotManagerStatus").textContent = isError ? "" : message;
    document.getElementById("lotManagerError").textContent = isError ? message : "";
}

function createLotPart()
{
    return { dff: Math.floor(Math.random() * 511) - 255 };
}

document.getElementById("loadLotsMainButton").addEventListener("click", () =>
{
    document.getElementById("lotManagerError").textContent = "";
    document.getElementById("lotManagerDialog").showModal();
});

document.getElementById("createLotButton").addEventListener("click", () =>
{
    const patchCount = document.getElementById("newPatchLotCount").valueAsNumber;
    const interposerCount = document.getElementById("newInterposerLotCount").valueAsNumber;
    if(
        !Number.isSafeInteger(patchCount) || patchCount < 1 || patchCount > 10000 ||
        !Number.isSafeInteger(interposerCount) || interposerCount < 1 || interposerCount > 10000
    )
    {
        setLotStatus("Enter patch and interposer counts between 1 and 10000.", true);
        return;
    }
    lotData = {
        version: 1,
        name: nameInput.value.trim() || "Demo Lot",
        patches: Array.from({ length: patchCount }, createLotPart),
        interposers: Array.from({ length: interposerCount }, createLotPart)
    };
    setLotStatus(
        "New lot ready: " + patchCount + " patches, " + interposerCount + " interposers.",
        false
    );
});

document.getElementById("importLotFile").addEventListener("change", async (event) =>
{
    const file = event.target.files[0];
    event.target.value = "";
    if(!file)
    {
        return;
    }
    try
    {
        const imported = JSON.parse(await file.text());
        const error = validateLot(imported);
        if(error)
        {
            setLotStatus("Could not import lot: " + error, true);
            return;
        }
        lotData = JSON.parse(JSON.stringify(imported));
        document.getElementById("newPatchLotCount").value =
            String(lotData.patches.length);
        document.getElementById("newInterposerLotCount").value =
            String(lotData.interposers.length);
        setLotStatus(
            "Imported lot: " + lotData.patches.length + " patches, " +
                lotData.interposers.length + " interposers.",
            false
        );
    }
    catch(error)
    {
        setLotStatus("Could not read lot JSON: " + error.message, true);
    }
});

document.getElementById("exportLotButton").addEventListener("click", () =>
{
    if(!lotData)
    {
        setLotStatus("Create or import a lot before exporting.", true);
        return;
    }
    const blob = new Blob([JSON.stringify(lotData, null, 2)], {
        type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
        (lotData.name?.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "lots") +
        ".json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setLotStatus("Lot JSON exported.", false);
});

document.getElementById("loadLotsButton").addEventListener("click", () =>
{
    if(!lotData)
    {
        setLotStatus("Create or import a lot before loading it.", true);
        return;
    }
    if(typeof window.loadMachineLots !== "function")
    {
        setLotStatus("The machine is not ready to load lots.", true);
        return;
    }
    const result = window.loadMachineLots(lotData);
    if(!result.success)
    {
        setLotStatus(result.message, true);
        return;
    }
    setLotStatus(result.message, false);
    document.getElementById("lotManagerDialog").close();
});

document.getElementById("closeLotManagerButton").addEventListener("click", () =>
{
    document.getElementById("lotManagerDialog").close();
});

document.addEventListener("keydown", (event) =>
{
    if(
        (event.key === "Delete" || event.key === "Backspace") &&
        !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)
    )
    {
        document.getElementById("deleteButton").click();
    }
});

async function loadUrlPreset()
{
    const params = new URLSearchParams(window.location.search);
    const presetName = params.has("preset")
        ? params.get("preset")
        : params.keys().next().value;
    if(!presetName)
    {
        return;
    }
    if(!/^[a-zA-Z0-9_-]+$/.test(presetName))
    {
        setStatus("Preset names may contain only letters, numbers, underscores, and hyphens.", "error");
        return;
    }

    setStatus("Loading " + presetName + " preset...", "");
    try
    {
        const [loadedProduct, loadedLot] = await Promise.all([
            fetch("./Products/" + encodeURIComponent(presetName) + ".json"),
            fetch("./Lots/" + encodeURIComponent(presetName) + ".json")
        ]);
        if(!loadedProduct.ok)
        {
            throw new Error("Could not load product file (HTTP " + loadedProduct.status + ").");
        }
        if(!loadedLot.ok)
        {
            throw new Error("Could not load lot file (HTTP " + loadedLot.status + ").");
        }

        const productData = await loadedProduct.json();
        const lotData = await loadedLot.json();
        const productError = validateProduct(productData);
        if(productError)
        {
            throw new Error("Invalid product: " + productError);
        }
        const lotError = validateLot(lotData);
        if(lotError)
        {
            throw new Error("Invalid lot: " + lotError);
        }

        const componentCount = productData.selectivePlacement?.enabled
            ? Math.min(lotData.patches.length, lotData.interposers.length)
            : 1;
        if(componentCount < 1)
        {
            throw new Error("The selective-placement preset needs patches and interposers.");
        }
        if(
            typeof window.loadMachineLots !== "function" ||
            typeof window.applyProductToMachine !== "function" ||
            typeof window.setProductionView !== "function"
        )
        {
            throw new Error("The machine is not ready to load the preset.");
        }

        const lotResult = window.loadMachineLots(lotData);
        if(!lotResult.success)
        {
            throw new Error(lotResult.message);
        }

        product = JSON.parse(JSON.stringify(productData));
        nameInput.value = product.name;
        selected = { type: "board", id: "board" };
        renderPanels();
        if(applyEditorProduct(product, componentCount))
        {
            document.getElementById("maxSpeedButton").click();
            window.setProductionView({ preset: true });
            setStatus("Loaded " + presetName + " product and lot. Start production when ready.", "success");
        }
    }
    catch(error)
    {
        setStatus("Could not load " + presetName + " preset: " + error.message, "error");
    }
}

document.addEventListener("DOMContentLoaded", () =>
{
    void loadUrlPreset();
});

new ResizeObserver(draw).observe(canvas);
renderPanels();
