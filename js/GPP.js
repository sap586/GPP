import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

////////////////////////////////////////////////////////
// SCENE
////////////////////////////////////////////////////////

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x181818);

////////////////////////////////////////////////////////
// CAMERA
////////////////////////////////////////////////////////

const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
);

camera.position.set(0, 70, 0.01);

let productionRadius = 35;

const PRODUCTION_MIN_RADIUS = 20;
const PRODUCTION_MAX_RADIUS = 160;
const PRESET_PRODUCTION_RADIUS = 51;

let productionYaw = 0;
let productionPitch = 0.35;

let mouseDown = false;

////////////////////////////////////////////////////////
// RENDERER
////////////////////////////////////////////////////////

const renderer = new THREE.WebGLRenderer({
    antialias: true
});

renderer.setSize(
    window.innerWidth,
    window.innerHeight
);

document.body.appendChild(renderer.domElement);
const clock = new THREE.Clock();

////////////////////////////////////////////////////////
// LIGHTING
////////////////////////////////////////////////////////

scene.add(
    new THREE.AmbientLight(
        0xffffff,
        2
    )
);

const sun = new THREE.DirectionalLight(
    0xffffff,
    2
);

sun.position.set(
    30,
    50,
    30
);

scene.add(sun);

////////////////////////////////////////////////////////
// FLOOR
////////////////////////////////////////////////////////

const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(
        40,
        50
    ),
    new THREE.MeshStandardMaterial({
        color:0x303030
    })
);

floor.rotation.x = -Math.PI / 2;

scene.add(floor);

////////////////////////////////////////////////////////
// FEEDER BOTTOM
////////////////////////////////////////////////////////

const feederBottom = new THREE.Mesh(
    new THREE.BoxGeometry(
        40,
        1,
        10
    ),
    new THREE.MeshStandardMaterial({
        color:0x0066ff
    })
);

feederBottom.position.set(
    0,
    0.5,
    -20
);

scene.add(feederBottom);

////////////////////////////////////////////////////////
// FEEDER TOP
////////////////////////////////////////////////////////

const feederTop = feederBottom.clone();

feederTop.position.z = 20;

scene.add(feederTop);

const FEEDER_WIDTH = 40;
const FEEDER_DEPTH = 10;
const FEEDER_SNAP_DIVISIONS = 36;
const feederSnapGuides = new THREE.Group();
const feederGuideMaterial = new THREE.LineBasicMaterial({
    color: 0xa9c8ff,
    transparent: true,
    opacity: 0.22
});
for(const feederZ of [-20, 20])
{
    const guidePoints = [];
    for(let division = 0; division <= FEEDER_SNAP_DIVISIONS; division++)
    {
        const x = -FEEDER_WIDTH / 2 + division * FEEDER_WIDTH / FEEDER_SNAP_DIVISIONS;
        guidePoints.push(
            x, 1.005, feederZ - FEEDER_DEPTH / 2,
            x, 1.005, feederZ + FEEDER_DEPTH / 2
        );
    }
    const guideGeometry = new THREE.BufferGeometry();
    guideGeometry.setAttribute("position", new THREE.Float32BufferAttribute(guidePoints, 3));
    feederSnapGuides.add(new THREE.LineSegments(guideGeometry, feederGuideMaterial));
}
scene.add(feederSnapGuides);

////////////////////////////////////////////////////////
// PCB AREA
////////////////////////////////////////////////////////

const pcbArea = new THREE.Mesh(
    new THREE.BoxGeometry(
        35,
        1,
        18
    ),
    new THREE.MeshStandardMaterial({
        color:0x00aa55
    })
);

pcbArea.position.set(
    0,
    1.5,
    0
);

const BOARD_ENTRY_X = -40;
const BOARD_CENTER_X = 0;
const BOARD_EXIT_X = 40;
const BOARD_CONVEYOR_SPEED = 75;
let boardTransferSpeed = BOARD_CONVEYOR_SPEED;
let beamMovementSpeedPercent = 100;
let pickPlaceSpeedPercent = 100;
const BOARD_LIFT_SPEED = 5;
const BOARD_BOTTOM_LOCAL_Y = 1;
const LIFT_PLATFORM_DOWN_Y = 0;
const LIFT_PLATFORM_UP_Y = 1.75;
const LIFT_PLATFORM_HEIGHT = 0.5;

const boardGroup = new THREE.Group();
boardGroup.position.set(BOARD_ENTRY_X, 0, 0);
boardGroup.add(pcbArea);
scene.add(boardGroup);

////////////////////////////////////////////////////////
// GANTRY RAILS
////////////////////////////////////////////////////////

const railMaterial =
new THREE.MeshStandardMaterial({
    color:0xbbbbbb
});

const rail1 = new THREE.Mesh(
    new THREE.BoxGeometry(
        45,
        1,
        1
    ),
    railMaterial
);

rail1.position.set(
    0,
    0,
    -8
);

scene.add(rail1);

const rail2 = rail1.clone();

rail2.position.z = 8;

scene.add(rail2);

let railSideOffset = 8;
let targetRailSideOffset = 8;

function adjustRailsToBoard()
{
    targetRailSideOffset =
        currentProduct.board.height / 2 + rail1.geometry.parameters.depth / 2;
}

////////////////////////////////////////////////////////
// CONVEYOR BELTS AND LIFT
////////////////////////////////////////////////////////

const RAIL_LENGTH = 45;
const BELT_RADIUS = 0.45;
const BELT_CENTER_Y = 0.55;
const BELT_WIDTH = 1.2;
const BELT_SEGMENT_COUNT = 96;
const beltEndX = RAIL_LENGTH / 2 - BELT_RADIUS;
const beltStraightLength = beltEndX * 2;
const beltLoopLength =
    beltStraightLength * 2 +
    Math.PI * 2 * BELT_RADIUS;
const beltSegmentPitch =
    beltLoopLength / BELT_SEGMENT_COUNT;

const beltTreads = [];
const conveyorRollers = [];

const beltTreadGeometry = new THREE.BoxGeometry(
    beltSegmentPitch * 0.9,
    0.12,
    BELT_WIDTH
);

const beltTreadMaterials = [
    new THREE.MeshStandardMaterial({
        color:0x252525,
        roughness:0.85
    }),
    new THREE.MeshStandardMaterial({
        color:0x383838,
        roughness:0.85
    })
];

function getBeltPoint(distance)
{
    let remaining =
        ((distance % beltLoopLength) + beltLoopLength) %
        beltLoopLength;

    if(remaining < beltStraightLength)
    {
        return {
            x: -beltEndX + remaining,
            y: BELT_CENTER_Y + BELT_RADIUS,
            angle: 0
        };
    }

    remaining -= beltStraightLength;

    const arcLength = Math.PI * BELT_RADIUS;

    if(remaining < arcLength)
    {
        const angle =
            Math.PI / 2 -
            remaining / BELT_RADIUS;

        return {
            x: beltEndX + BELT_RADIUS * Math.cos(angle),
            y: BELT_CENTER_Y + BELT_RADIUS * Math.sin(angle),
            angle: angle - Math.PI / 2
        };
    }

    remaining -= arcLength;

    if(remaining < beltStraightLength)
    {
        return {
            x: beltEndX - remaining,
            y: BELT_CENTER_Y - BELT_RADIUS,
            angle: Math.PI
        };
    }

    remaining -= beltStraightLength;

    const angle =
        -Math.PI / 2 -
        remaining / BELT_RADIUS;

    return {
        x: -beltEndX + BELT_RADIUS * Math.cos(angle),
        y: BELT_CENTER_Y + BELT_RADIUS * Math.sin(angle),
        angle: angle - Math.PI / 2
    };
}

for(const beltSide of [-1, 1])
{
    const beltZ = beltSide * railSideOffset;
    for(let i = 0; i < BELT_SEGMENT_COUNT; i++)
    {
        const tread = new THREE.Mesh(
            beltTreadGeometry,
            beltTreadMaterials[i % beltTreadMaterials.length]
        );

        const distance = i * beltSegmentPitch;
        const point = getBeltPoint(distance);

        tread.position.set(
            point.x,
            point.y,
            beltZ
        );
        tread.rotation.z = point.angle;

        scene.add(tread);
        beltTreads.push({
            mesh: tread,
            distance,
            side: beltSide
        });
    }

    for(const rollerX of [-beltEndX, beltEndX])
    {
        const roller = new THREE.Group();
        roller.position.set(
            rollerX,
            BELT_CENTER_Y,
            beltZ
        );

        const drum = new THREE.Mesh(
            new THREE.CylinderGeometry(
                BELT_RADIUS,
                BELT_RADIUS,
                BELT_WIDTH,
                24
            ),
            new THREE.MeshStandardMaterial({
                color:0x777777,
                metalness:0.55,
                roughness:0.4
            })
        );

        drum.rotation.x = Math.PI / 2;
        roller.add(drum);

        for(const bearingSide of [-1, 1])
        {
            const bearing = new THREE.Mesh(
                new THREE.CylinderGeometry(
                    0.17,
                    0.17,
                    0.14,
                    16
                ),
                new THREE.MeshStandardMaterial({
                    color:0xb0b0b0,
                    metalness:0.65,
                    roughness:0.35
                })
            );

            bearing.rotation.x = Math.PI / 2;
            bearing.position.z =
                bearingSide * (BELT_WIDTH / 2 + 0.07);
            roller.add(bearing);
        }

        scene.add(roller);
        conveyorRollers.push({
            mesh: roller,
            side: beltSide
        });
    }
}

const liftPlatform = new THREE.Mesh(
    new THREE.BoxGeometry(
        22,
        LIFT_PLATFORM_HEIGHT,
        14
    ),
    new THREE.MeshStandardMaterial({
        color:0x777777,
        metalness:0.45,
        roughness:0.5
    })
);

liftPlatform.position.set(
    0,
    LIFT_PLATFORM_DOWN_Y,
    0
);

scene.add(liftPlatform);

const lockClamps = [];
const clampOpenY = 3.8;
const clampLockedY = 3.2;

for(const clampX of [-15, 15])
{
    for(const clampZ of [-7.5, 7.5])
    {
        const clamp = new THREE.Mesh(
            new THREE.BoxGeometry(
                2,
                0.4,
                1.5
            ),
            new THREE.MeshStandardMaterial({
                color:0xaaaaaa,
                metalness:0.5,
                roughness:0.4
            })
        );

        clamp.position.set(
            clampX,
            clampOpenY,
            clampZ
        );
        clamp.visible = false;

        scene.add(clamp);
        lockClamps.push(clamp);
    }
}

////////////////////////////////////////////////////////
// GANTRY
////////////////////////////////////////////////////////

const gantry = new THREE.Group();

const beam = new THREE.Mesh(
    new THREE.BoxGeometry(
        2,
        2,
        18
    ),
    new THREE.MeshStandardMaterial({
        color:0xff8800
    })
);

beam.rotation.set(
    THREE.MathUtils.degToRad(0), // X
    THREE.MathUtils.degToRad(90), // Y
    THREE.MathUtils.degToRad(0)  // Z
);

gantry.add(beam);

////////////////////////////////////////////////////////
// HEAD
////////////////////////////////////////////////////////

const head = new THREE.Mesh(
    new THREE.BoxGeometry(
        2,
        2,
        2
    ),
    new THREE.MeshStandardMaterial({
        color:0xff3333
    })
);

head.position.y = -2;

gantry.add(head);

////////////////////////////////////////////////////////
// NOZZLE
////////////////////////////////////////////////////////

const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(
        0.4,
        0.4,
        4
    ),
    new THREE.MeshStandardMaterial({
        color:0xffff00
    })
);

nozzle.position.y = -5;

gantry.add(nozzle);

gantry.position.y = 12;

scene.add(gantry);

////////////////////////////////////////////////////////
// PART
////////////////////////////////////////////////////////

function createPart(
    color = 0xffffff,
    parent = scene,
    dimensions = { width: 1, height: 1, length: 1 }
)
{
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(
            dimensions.width,
            dimensions.height,
            dimensions.length
        ),
        new THREE.MeshStandardMaterial({
            color
        })
    );

    parent.add(mesh);

    return mesh;
}

let movingPart = createPart();

////////////////////////////////////////////////////////
// PLACEMENTS
////////////////////////////////////////////////////////

let placements = [
    [0,0]
];

let placementIndex = 0;
let carried = false;
let matrixTrayPocketIndex = 0;

const placedParts = [];

let currentProduct = {
    version: 1,
    name: "Untitled Product",
    board: {
        width: 35,
        height: 18
    },
    component: {
        width: 1,
        height: 1,
        length: 1
    },
    circuits: [],
    placements: placements.map(([x, y], index) => ({
        id: "placement-" + (index + 1),
        circuitId: null,
        x: x + 17.5,
        y: 9 - y
    })),
    matrixTray: {
        enabled: false,
        rows: 5,
        columns: 5,
        startCorner: "top-left",
        serpentine: true
    }
};

let machineLots = {
    patches: [],
    interposers: [],
    patchIndex: 0,
    interposerIndex: 0,
    patchesProcessed: 0,
    interposersProcessed: 0
};

const productCircuitsGroup = new THREE.Group();
boardGroup.add(productCircuitsGroup);
const matrixTrayGroup = new THREE.Group();
scene.add(matrixTrayGroup);
let matrixTrayPosition = { x: 0, z: -20 };
let trayDisplays = [];
let trayDrag = null;
let trayPointerDown = false;
const trayRaycaster = new THREE.Raycaster();
const trayPointer = new THREE.Vector2();
const trayDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.22);
const trayDragPoint = new THREE.Vector3();

try
{
    const savedPosition = JSON.parse(localStorage.getItem("gpp-matrix-tray-position"));
    if(savedPosition && Number.isFinite(savedPosition.x) && Number.isFinite(savedPosition.z))
    {
        matrixTrayPosition = savedPosition;
    }
}
catch(error)
{
    matrixTrayPosition = { x: 0, z: -20 };
}

function matrixTraySettings()
{
    return currentProduct.matrixTray || {
        enabled: false,
        rows: 5,
        columns: 5,
        startCorner: "top-left",
        serpentine: true
    };
}

function matrixTrayCapacity()
{
    const tray = matrixTraySettings();
    return tray.rows * tray.columns;
}

function matrixTrayLayout(tray, trayCount = 1)
{
    const gap = 0.75;
    const availableWidth = FEEDER_WIDTH - 0.6 - gap * (trayCount - 1);
    const pitch = Math.min(
        1.3,
        availableWidth / (tray.columns * trayCount),
        8 / tray.rows
    );
    const width = pitch * tray.columns;
    const depth = pitch * tray.rows;
    return {
        pitch,
        width,
        depth,
        left: -width / 2,
        top: depth / 2
    };
}

function matrixTrayPocketPosition(index, tray, layout = matrixTrayLayout(tray))
{
    const rowStep = Math.floor(index / tray.columns);
    let columnStep = index % tray.columns;
    const startsRight = tray.startCorner.endsWith("right");
    const startsBottom = tray.startCorner.startsWith("bottom");
    if(tray.serpentine && rowStep % 2 === 1)
    {
        columnStep = tray.columns - 1 - columnStep;
    }

    const row = startsBottom ? tray.rows - 1 - rowStep : rowStep;
    const column = startsRight ? tray.columns - 1 - columnStep : columnStep;
    return {
        x: layout.left + (column + 0.5) * layout.pitch,
        z: layout.top - (row + 0.5) * layout.pitch
    };
}

function boundedMatrixTrayPosition(x, z, tray)
{
    const layout = matrixTrayLayout(tray);
    const halfWidth = FEEDER_WIDTH / 2;
    const halfDepth = FEEDER_DEPTH / 2;
    return {
        x: THREE.MathUtils.clamp(
            x,
            -halfWidth + layout.width / 2,
            halfWidth - layout.width / 2
        ),
        z: THREE.MathUtils.clamp(
            z,
            -20 - halfDepth + layout.depth / 2,
            -20 + halfDepth - layout.depth / 2
        )
    };
}

function snapMatrixTrayX(x, tray)
{
    const divisionWidth = FEEDER_WIDTH / FEEDER_SNAP_DIVISIONS;
    const snappedX = -FEEDER_WIDTH / 2 +
        Math.round((x + FEEDER_WIDTH / 2) / divisionWidth) * divisionWidth;
    return boundedMatrixTrayPosition(snappedX, matrixTrayPosition.z, tray).x;
}

function worldMatrixTrayPocketPosition(index, tray)
{
    const pocket = matrixTrayPocketPosition(index, tray);
    return {
        x: matrixTrayGroup.position.x + pocket.x,
        z: matrixTrayGroup.position.z + pocket.z
    };
}

function saveMatrixTrayPosition()
{
    try
    {
        localStorage.setItem("gpp-matrix-tray-position", JSON.stringify(matrixTrayPosition));
    }
    catch(error)
    {
        // The current machine session still keeps the tray position in memory.
    }
}

function setTrayPointerRay(event)
{
    const rect = renderer.domElement.getBoundingClientRect();
    trayPointer.set(
        (event.clientX - rect.left) / rect.width * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    trayRaycaster.setFromCamera(trayPointer, camera);
}

function pointerHitsMatrixTray(event)
{
    if(
        !matrixTraySettings().enabled ||
        currentProduct.selectivePlacement?.enabled ||
        matrixTrayGroup.children.length === 0
    )
    {
        return false;
    }
    setTrayPointerRay(event);
    return trayRaycaster.intersectObjects(matrixTrayGroup.children, false).length > 0;
}

renderer.domElement.addEventListener("pointerdown", (event) =>
{
    if(event.button !== 0 || !pointerHitsMatrixTray(event))
    {
        return;
    }
    trayPointerDown = true;
    setTrayPointerRay(event);
    if(!trayRaycaster.ray.intersectPlane(trayDragPlane, trayDragPoint))
    {
        return;
    }
    trayDrag = {
        pointerId: event.pointerId,
        offsetX: matrixTrayPosition.x - trayDragPoint.x,
        offsetZ: matrixTrayPosition.z - trayDragPoint.z
    };
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.style.cursor = "grabbing";
    event.preventDefault();
});

renderer.domElement.addEventListener("pointermove", (event) =>
{
    if(!trayDrag || trayDrag.pointerId !== event.pointerId)
    {
        if(!trayDrag)
        {
            renderer.domElement.style.cursor = pointerHitsMatrixTray(event)
                ? "grab"
                : "default";
        }
        return;
    }
    setTrayPointerRay(event);
    if(!trayRaycaster.ray.intersectPlane(trayDragPlane, trayDragPoint))
    {
        return;
    }
    const position = boundedMatrixTrayPosition(
        trayDragPoint.x + trayDrag.offsetX,
        trayDragPoint.z + trayDrag.offsetZ,
        matrixTraySettings()
    );
    matrixTrayPosition = position;
    matrixTrayGroup.position.set(position.x, 0, position.z);
    event.preventDefault();
});

function finishTrayDrag(event)
{
    if(trayDrag && trayDrag.pointerId === event.pointerId)
    {
        const tray = matrixTraySettings();
        matrixTrayPosition.x = snapMatrixTrayX(matrixTrayPosition.x, tray);
        matrixTrayPosition = boundedMatrixTrayPosition(
            matrixTrayPosition.x,
            matrixTrayPosition.z,
            tray
        );
        matrixTrayGroup.position.set(matrixTrayPosition.x, 0, matrixTrayPosition.z);
        saveMatrixTrayPosition();
        trayDrag = null;
        event.preventDefault();
    }
    trayPointerDown = false;
}

renderer.domElement.addEventListener("pointerup", finishTrayDrag);
renderer.domElement.addEventListener("pointercancel", finishTrayDrag);

function updateMatrixTrayParts()
{
    if(trayDisplays.length === 0)
    {
        return;
    }
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    for(const display of trayDisplays)
    {
        const partMesh = display.partMesh;
        const items = display.getItems();
        for(let index = 0; index < display.pockets.length; index++)
        {
            const pocket = display.pockets[index];
            position.set(pocket.x, 1.48, pocket.z);
            scale.set(pocket.width, 0.45, pocket.depth);
            if(!items[index])
            {
                scale.set(0, 0, 0);
            }
            matrix.compose(position, quaternion, scale);
            partMesh.setMatrixAt(index, matrix);
        }
        partMesh.instanceMatrix.needsUpdate = true;
    }
}

function renderMatrixTray()
{
    while(matrixTrayGroup.children.length > 0)
    {
        const child = matrixTrayGroup.children[0];
        matrixTrayGroup.remove(child);
        child.geometry.dispose();
        if(Array.isArray(child.material))
        {
            child.material.forEach((material) => material.dispose());
        }
        else
        {
            child.material.dispose();
        }
    }
    trayDisplays = [];
    const tray = matrixTraySettings();
    const selective = Boolean(currentProduct.selectivePlacement?.enabled);
    if(!tray.enabled && !selective)
    {
        renderer.domElement.style.cursor = "default";
        updateTrayCycleButton();
        return;
    }

    const selectedBuffers = selective
        ? (currentProduct.selectivePlacement?.bufferLocations || [])
            .map((enabled, index) => enabled ? index : -1)
            .filter((index) => index >= 0)
        : [];
    const trayCount = selective ? 1 + selectedBuffers.length : 1;
    const layout = matrixTrayLayout(tray, trayCount);
    const gap = 0.75;
    const totalWidth = trayCount * layout.width + (trayCount - 1) * gap;
    const anchorX = selective
        ? FEEDER_WIDTH / 2 - totalWidth / 2 - 0.3
        : matrixTrayPosition.x;
    const anchorZ = selective ? -20 : matrixTrayPosition.z;
    const addTrayDisplay = (label, offsetX, getItems) =>
    {
        const isBuffer = label !== "feeder";
        const isInactiveBuffer = isBuffer && !useSelectedBufferLocations;
        const base = new THREE.Mesh(
            new THREE.BoxGeometry(layout.width + 0.2, 0.18, layout.depth + 0.2),
            new THREE.MeshStandardMaterial({
                color: isInactiveBuffer
                    ? 0x4a4f54
                    : selective && isBuffer ? 0x252a30 : 0x303840,
                metalness: 0.25,
                roughness: 0.65
            })
        );
        base.position.set(offsetX, 1.12, 0);
        matrixTrayGroup.add(base);

        const gridPoints = [];
        for(let column = 0; column <= tray.columns; column++)
        {
            const x = offsetX + layout.left + column * layout.pitch;
            gridPoints.push(x, 1.22, layout.top - layout.depth, x, 1.22, layout.top);
        }
        for(let row = 0; row <= tray.rows; row++)
        {
            const z = layout.top - row * layout.pitch;
            gridPoints.push(
                offsetX + layout.left, 1.22, z,
                offsetX + layout.left + layout.width, 1.22, z
            );
        }
        const gridGeometry = new THREE.BufferGeometry();
        gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
        matrixTrayGroup.add(new THREE.LineSegments(
            gridGeometry,
            new THREE.LineBasicMaterial({
                color: isInactiveBuffer ? 0x686e74 : 0xaeb8c2
            })
        ));

        const capacity = tray.rows * tray.columns;
        const pockets = [];
        for(let index = 0; index < capacity; index++)
        {
            const pocket = matrixTrayPocketPosition(index, tray, layout);
            pockets.push({
                ...pocket,
                x: pocket.x + offsetX,
                width: layout.pitch * 0.86,
                depth: layout.pitch * 0.86
            });
        }
        const partMesh = new THREE.InstancedMesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial({
                color: isInactiveBuffer
                    ? 0x777d83
                    : selective && isBuffer ? 0x75b8ff : 0xffc247,
                metalness: 0.15,
                roughness: 0.45
            }),
            capacity
        );
        partMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        matrixTrayGroup.add(partMesh);
        trayDisplays.push({ label, pockets, partMesh, getItems });
    };

    const feederTrayOffset = totalWidth / 2 - layout.width / 2;
    addTrayDisplay(
        "feeder",
        feederTrayOffset,
        () => selective
            ? selectiveProductionRun?.feederTray || []
            : Array.from({ length: tray.rows * tray.columns }, (_, index) =>
                index < matrixTrayPocketIndex ||
                (machineLots.patches.length > 0 &&
                 machineLots.patchIndex + index - matrixTrayPocketIndex >= machineLots.patches.length)
                    ? null
                    : true)
    );
    selectedBuffers.forEach((bufferIndex, index) =>
    {
        addTrayDisplay(
            "buffer-" + (bufferIndex + 1),
            feederTrayOffset - (index + 1) * (layout.width + gap),
            () => selectiveProductionRun?.buffers[bufferIndex] || []
        );
    });

    if(!selective)
    {
        matrixTrayPosition = boundedMatrixTrayPosition(
            matrixTrayPosition.x,
            matrixTrayPosition.z,
            tray
        );
    }
    matrixTrayGroup.position.set(
        selective ? anchorX : matrixTrayPosition.x,
        0,
        selective ? anchorZ : matrixTrayPosition.z
    );
    renderer.domElement.style.cursor = selective ? "default" : "grab";
    if(!selective)
    {
        saveMatrixTrayPosition();
    }
    updateMatrixTrayParts();
    updateTrayCycleButton();
}

function updateMovingPartVisibility()
{
    movingPart.visible = carried ||
        (!matrixTraySettings().enabled && !currentProduct.selectivePlacement?.enabled);
}

function updateTrayCycleButton()
{
    const button = document.getElementById("cycleTrayButton");
    if(!button)
    {
        return;
    }
    const empty = !currentProduct.selectivePlacement?.enabled &&
        matrixTraySettings().enabled &&
        matrixTrayPocketIndex >= matrixTrayCapacity();
    button.disabled = !empty;
    button.classList.toggle("tray-ready", empty);
}

function isValidProduct(product)
{
    if(
        !product ||
        product.version !== 1 ||
        typeof product.name !== "string" ||
        !product.name.trim() ||
        !product.board ||
        !Number.isFinite(product.board.width) ||
        !Number.isFinite(product.board.height) ||
        product.board.width <= 0 ||
        product.board.height <= 0 ||
        !Array.isArray(product.circuits) ||
        !Array.isArray(product.placements)
    )
    {
        return false;
    }

    if(product.component && (
        ![product.component.width, product.component.height, product.component.length].every(Number.isFinite) ||
        product.component.width <= 0 ||
        product.component.height <= 0 ||
        product.component.length <= 0
    ))
    {
        return false;
    }

    if(product.matrixTray)
    {
        const tray = product.matrixTray;
        if(
            typeof tray.enabled !== "boolean" ||
            !Number.isInteger(tray.rows) || tray.rows < 1 || tray.rows > 50 ||
            !Number.isInteger(tray.columns) || tray.columns < 1 || tray.columns > 50 ||
            !["top-left", "top-right", "bottom-left", "bottom-right"].includes(tray.startCorner) ||
            typeof tray.serpentine !== "boolean"
        )
        {
            return false;
        }
    }

    const ids = new Set();
    for(const circuit of product.circuits)
    {
        if(
            !circuit ||
            typeof circuit.id !== "string" ||
            !circuit.id ||
            ids.has(circuit.id) ||
            typeof circuit.name !== "string" ||
            !circuit.name.trim() ||
            ![circuit.x, circuit.y, circuit.width, circuit.height].every(Number.isFinite) ||
            circuit.x < 0 ||
            circuit.y < 0 ||
            circuit.width <= 0 ||
            circuit.height <= 0 ||
            circuit.x + circuit.width > product.board.width ||
            circuit.y + circuit.height > product.board.height
        )
        {
            return false;
        }
        ids.add(circuit.id);
    }

    for(const placement of product.placements)
    {
        if(
            !placement ||
            typeof placement.id !== "string" ||
            !placement.id ||
            ids.has(placement.id) ||
            !Number.isFinite(placement.x) ||
            !Number.isFinite(placement.y) ||
            placement.x < 0 ||
            placement.y < 0
        )
        {
            return false;
        }
        ids.add(placement.id);

        if(placement.circuitId)
        {
            const circuit = product.circuits.find(
                (item) => item.id === placement.circuitId
            );
            if(!circuit || placement.x > circuit.width || placement.y > circuit.height)
            {
                return false;
            }
        }
        else if(
            placement.x > product.board.width ||
            placement.y > product.board.height
        )
        {
            return false;
        }
    }

    return true;
}

////////////////////////////////////////////////////////
// MACHINE STATE
////////////////////////////////////////////////////////

let machineRunning = false;
let state = "moveToPick";
let boardAction = "outside";
let productionRunning = false;
let completedBoardCount = 0;
let productionBoardLimit = null;
let productionComponentLimit = null;
let productionComponentsPlaced = 0;
let productionStartBoardCount = 0;
let selectiveProductionPlacementCount = 0;
let selectiveProductionRun = null;
let useSelectedBufferLocations = true;
let productionLotReport = null;
let fifoLotCycle = null;
let activeBoardPlacementCount = placements.length;
let productLoadedAt = null;
let lastDisplayedElapsedSecond = -1;

function activeSelectiveBufferLocations()
{
    const locations = currentProduct.selectivePlacement?.bufferLocations || [];
    return [0, 1, 2].map((index) =>
        useSelectedBufferLocations && Boolean(locations[index])
    );
}

function updateSelectiveBufferControl()
{
    const control = document.getElementById("selectiveBufferControl");
    const input = document.getElementById("useSelectedBufferLocations");
    const selectiveEnabled = Boolean(currentProduct.selectivePlacement?.enabled);
    control.hidden = !selectiveEnabled;
    input.checked = useSelectedBufferLocations;
    input.disabled = !selectiveEnabled || Boolean(selectiveProductionRun);
    input.title = selectiveProductionRun
        ? "Buffer locations cannot be changed during a selective-placement run."
        : "Use the buffer locations selected in the product.";
}

function updateTotalTime()
{
    if(productLoadedAt === null)
    {
        return;
    }
    const elapsedSecond = Math.floor((performance.now() - productLoadedAt) / 1000);
    if(elapsedSecond === lastDisplayedElapsedSecond)
    {
        return;
    }
    lastDisplayedElapsedSecond = elapsedSecond;
    const minutes = Math.floor(elapsedSecond / 60);
    const seconds = elapsedSecond % 60;
    document.getElementById("totalTime").textContent =
        "Total time: " +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");
}

function startTotalTime()
{
    productLoadedAt = performance.now();
    lastDisplayedElapsedSecond = -1;
    updateTotalTime();
}

function clearTotalTime()
{
    productLoadedAt = null;
    lastDisplayedElapsedSecond = -1;
    document.getElementById("totalTime").textContent = "Total time: 00:00";
}

function stopTotalTime()
{
    updateTotalTime();
    productLoadedAt = null;
}

function getCurrentBoardPlacementCount()
{
    if(!selectiveProductionRun)
    {
        if(productionComponentLimit !== null)
        {
            return Math.max(
                0,
                Math.min(
                    placements.length,
                    productionComponentLimit - productionComponentsPlaced
                )
            );
        }
        return placements.length;
    }
    return Math.min(
        placements.length,
        selectiveProductionPlacementCount - selectiveProductionRun.completed.length
    );
}

function classifyDff(value, categories)
{
    const category = categories.find((item) =>
        value >= item.min && value < item.max
    );
    return category ? category.id : "Uncategorized";
}

function findAvoidingPriority(patch, interposer, priorities)
{
    const patchCategory = patch.category === "Uncategorized"
        ? null
        : patch.category;
    const interposerCategory = interposer.category === "Uncategorized"
        ? null
        : interposer.category;
    return priorities.find((priority) =>
        (priority.patchCategory || null) === patchCategory &&
        (priority.interposerCategory || null) === interposerCategory
    ) || null;
}

function createSelectivePart(categories, lotPart)
{
    const dff = lotPart.dff;
    return {
        dff,
        category: classifyDff(dff, categories)
    };
}

function createSelectiveProductionPair(patch, interposer)
{
    const selective = currentProduct.selectivePlacement;
    const avoidingPriority = findAvoidingPriority(
        patch,
        interposer,
        selective.avoidingPriorities
    );
    return {
        patch,
        interposer,
        avoidingPriority: avoidingPriority ? avoidingPriority.id : null
    };
}

function createSelectiveProductionRun()
{
    const selective = currentProduct.selectivePlacement;
    const capacity = matrixTrayCapacity();
    return {
        completed: [],
        patchCount: selectiveProductionPlacementCount,
        nextPatchIndex: 0,
        feederTray: Array(capacity).fill(null),
        buffers: activeSelectiveBufferLocations().map((enabled) =>
            enabled ? Array(capacity).fill(null) : []
        ),
        cycle: null
    };
}

function selectiveRunHasPatches(run)
{
    return Boolean(run && (
        run.feederTray.some(Boolean) ||
        run.buffers.some((buffer) => buffer.some(Boolean))
    ));
}

function selectiveRunHasInterposer(run)
{
    return Boolean(run && run.cycle);
}

function loadSelectiveFeederTray(run)
{
    if(run.feederTray.some(Boolean) || run.nextPatchIndex >= run.patchCount)
    {
        return false;
    }
    for(let slot = 0; slot < run.feederTray.length; slot++)
    {
        if(run.nextPatchIndex >= run.patchCount)
        {
            break;
        }
        const lotPart = machineLots.patches[machineLots.patchIndex];
        if(!lotPart)
        {
            break;
        }
        run.feederTray[slot] = createSelectivePart(
            currentProduct.selectivePlacement.patchCategories,
            lotPart
        );
        machineLots.patchIndex++;
        run.nextPatchIndex++;
    }
    updateMatrixTrayParts();
    return true;
}

function getSelectiveAction(run)
{
    const cycle = run.cycle;
    const buffers = run.buffers;
    for(let bufferIndex = 0; bufferIndex < buffers.length; bufferIndex++)
    {
        const buffer = buffers[bufferIndex];
        for(let slot = 0; slot < buffer.length; slot++)
        {
            const patch = buffer[slot];
            if(patch && !findAvoidingPriority(
                patch,
                cycle.interposer,
                currentProduct.selectivePlacement.avoidingPriorities
            ))
            {
                return {
                    patch,
                    source: { type: "buffer", bufferIndex, slot },
                    destination: { type: "board" }
                };
            }
        }
    }

    loadSelectiveFeederTray(run);
    const feederSlot = run.feederTray.findIndex(Boolean);
    if(feederSlot >= 0)
    {
        const patch = run.feederTray[feederSlot];
        const priority = findAvoidingPriority(
            patch,
            cycle.interposer,
            currentProduct.selectivePlacement.avoidingPriorities
        );
        if(!priority)
        {
            return {
                patch,
                source: { type: "feeder", slot: feederSlot },
                destination: { type: "board" }
            };
        }

        for(let bufferIndex = 0; bufferIndex < buffers.length; bufferIndex++)
        {
            const buffer = buffers[bufferIndex];
            const slot = buffer.findIndex((item) => !item);
            if(slot >= 0)
            {
                return {
                    patch,
                    source: { type: "feeder", slot: feederSlot },
                    destination: { type: "buffer", bufferIndex, slot }
                };
            }
        }
    }

    let bestAction = null;
    let bestRank = -1;
    for(let bufferIndex = 0; bufferIndex < buffers.length; bufferIndex++)
    {
        const buffer = buffers[bufferIndex];
        for(let slot = 0; slot < buffer.length; slot++)
        {
            const patch = buffer[slot];
            if(!patch)
            {
                continue;
            }
            const priority = findAvoidingPriority(
                patch,
                cycle.interposer,
                currentProduct.selectivePlacement.avoidingPriorities
            );
            const match = priority ? /^AP(\d+)$/.exec(priority.id) : null;
            const rank = match ? Number(match[1]) : 0;
            if(!bestAction || rank > bestRank)
            {
                bestRank = rank;
                bestAction = {
                    patch,
                    source: { type: "buffer", bufferIndex, slot },
                    destination: { type: "board" }
                };
            }
        }
    }

    if(feederSlot >= 0)
    {
        const patch = run.feederTray[feederSlot];
        const priority = findAvoidingPriority(
            patch,
            cycle.interposer,
            currentProduct.selectivePlacement.avoidingPriorities
        );
        const match = priority ? /^AP(\d+)$/.exec(priority.id) : null;
        const rank = match ? Number(match[1]) : 0;
        if(!bestAction || rank > bestRank)
        {
            bestAction = {
                patch,
                source: { type: "feeder", slot: feederSlot },
                destination: { type: "board" }
            };
        }
    }

    return bestAction;
}

function getSelectiveTrayPosition(source)
{
    const label = source.type === "feeder"
        ? "feeder"
        : "buffer-" + (source.bufferIndex + 1);
    const display = trayDisplays.find((item) => item.label === label);
    const pocket = display && display.pockets[source.slot];
    if(!pocket)
    {
        throw new Error("Selective Placement tray pocket is not available.");
    }
    return {
        x: matrixTrayGroup.position.x + pocket.x,
        z: matrixTrayGroup.position.z + pocket.z
    };
}

function takeSelectivePatch(run, action)
{
    if(action.source.type === "feeder")
    {
        run.feederTray[action.source.slot] = null;
    }
    else
    {
        run.buffers[action.source.bufferIndex][action.source.slot] = null;
    }
    updateMatrixTrayParts();
}

function placeSelectivePatchInBuffer(run, action)
{
    run.buffers[action.destination.bufferIndex][action.destination.slot] = action.patch;
    run.cycle.action = null;
    updateMatrixTrayParts();
}

function avoidingPriorityColor(priorityId)
{
    const shades =
    [
        "#7f0000",
        "#990000",
        "#b30000",
        "#cc1a1a",
        "#d93636",
        "#e05252",
        "#e66b6b",
        "#ec8585",
        "#f29e9e"
    ];
    const match = /^AP(\d+)$/.exec(priorityId);
    const priority = match ? Number(match[1]) : shades.length;
    return shades[Math.min(Math.max(priority, 1), shades.length) - 1];
}

function showSelectiveProductionReport(run)
{
    const rows = document.getElementById("selectiveProductionReportRows");
    rows.replaceChildren();
    document.getElementById("selectiveProductionReportSummary").textContent =
        "Completed " + run.completed.length + " placements.";
    run.completed.forEach((job, index) =>
    {
        const row = document.createElement("tr");
        const placementCell = document.createElement("td");
        const patchCell = document.createElement("td");
        const interposerCell = document.createElement("td");
        const priorityCell = document.createElement("td");
        placementCell.textContent = String(index + 1);
        patchCell.textContent = job.patch
            ? job.patch.category + " (DFF " + job.patch.dff + ")"
            : "No patch lot";
        interposerCell.textContent = job.interposer
            ? job.interposer.category + " (DFF " + job.interposer.dff + ")"
            : "No interposer lot";
        if(job.lotMode)
        {
            priorityCell.textContent = job.lotMode;
            row.style.backgroundColor = "#2e7d32";
            row.style.color = "#ffffff";
        }
        else if(job.avoidingPriority)
        {
            priorityCell.textContent = job.avoidingPriority;
            row.classList.add("avoiding-priority-row");
            row.style.backgroundColor = avoidingPriorityColor(job.avoidingPriority);
            row.style.color = Number(job.avoidingPriority.slice(2)) <= 4
                ? "#ffffff"
                : "#261010";
        }
        else
        {
            priorityCell.textContent = "None";
            row.style.backgroundColor = "#2e7d32";
            row.style.color = "#ffffff";
        }
        row.append(placementCell, patchCell, interposerCell, priorityCell);
        rows.appendChild(row);
    });
    document.getElementById("selectiveProductionReport").showModal();
}

function finishFifoLotReport()
{
    const report = productionLotReport;
    productionLotReport = null;
    if(report && report.completed.length > 0)
    {
        showSelectiveProductionReport(report);
    }
}

function finishSelectiveProduction()
{
    const completedRun = selectiveProductionRun;
    if(!completedRun || completedRun.completed.length < selectiveProductionPlacementCount)
    {
        return;
    }
    selectiveProductionRun = null;
    updateSelectiveBufferControl();
    productionRunning = false;
    stopTotalTime();
    showSelectiveProductionReport(completedRun);
}

////////////////////////////////////////////////////////
// CAMERA STATE
////////////////////////////////////////////////////////

let viewMode = "top";
let topAngle = 0;
let targetTopAngle = 0;
let productionViewIndex = 0;
const productionViews =
[
    { x:  0, y:18, z:-35 },
    { x: 15, y:18, z:-35 },
    { x: 30, y:18, z:-35 },
    { x:-15, y:18, z:-35 },
    { x:-30, y:18, z:-35 }
];

const productionAngleStep = Math.PI / 4;
	
	

////////////////////////////////////////////////////////
// UI FUNCTIONS
////////////////////////////////////////////////////////

window.loadProduct = () =>
{
    window.openProductEditor(currentProduct);
};

window.applyProductToMachine = (product, requestedComponentCount) =>
{
    if(boardAction !== "outside" || machineRunning || carried)
    {
        return {
            success: false,
            message: "Move the board out and stop the machine before applying a product."
        };
    }

    if(!isValidProduct(product))
    {
        return {
            success: false,
            message: "The product data is incomplete or invalid."
        };
    }

    if(!Number.isSafeInteger(requestedComponentCount) || requestedComponentCount < 1)
    {
        return {
            success: false,
            message: "Enter a positive whole number of components for this production run."
        };
    }

    currentProduct = {
        ...product,
        component: product.component || { width: 1, height: 1, length: 1 },
        selectivePlacement: product.selectivePlacement || {
            enabled: false,
            bufferLocations: [false, false, false],
            patchCategories: [],
            interposerCategories: [],
            avoidingPriorities: []
        }
    };
    useSelectedBufferLocations = true;
    selectiveProductionPlacementCount =
        currentProduct.selectivePlacement.enabled ? requestedComponentCount : 0;
    productionComponentLimit =
        currentProduct.selectivePlacement.enabled ? null : requestedComponentCount;
    productionComponentsPlaced = 0;
    pcbArea.geometry.dispose();
    pcbArea.geometry = new THREE.BoxGeometry(
        product.board.width,
        1,
        product.board.height
    );

    movingPart.geometry.dispose();
    movingPart.geometry = new THREE.BoxGeometry(
        currentProduct.component.width,
        currentProduct.component.height,
        currentProduct.component.length
    );

    while(productCircuitsGroup.children.length > 0)
    {
        const circuitMesh = productCircuitsGroup.children[0];
        productCircuitsGroup.remove(circuitMesh);
        circuitMesh.geometry.dispose();
        circuitMesh.material.dispose();
    }

    for(const circuit of product.circuits)
    {
        const circuitMesh = new THREE.Mesh(
            new THREE.BoxGeometry(
                circuit.width,
                0.12,
                circuit.height
            ),
            new THREE.MeshStandardMaterial({
                color: 0x9977dd
            })
        );

        circuitMesh.position.set(
            circuit.x + circuit.width / 2 - product.board.width / 2,
            2.06,
            product.board.height / 2 - circuit.y - circuit.height / 2
        );
        productCircuitsGroup.add(circuitMesh);
    }

    placements = product.placements.map((placement) =>
    {
        const circuit = placement.circuitId
            ? product.circuits.find((item) => item.id === placement.circuitId)
            : null;

        return [
            placement.x + (circuit ? circuit.x : 0) - product.board.width / 2,
            product.board.height / 2 - placement.y - (circuit ? circuit.y : 0)
        ];
    });

    selectiveProductionRun = null;
    updateSelectiveBufferControl();
    fifoLotCycle = null;
    productionLotReport =
        currentProduct.selectivePlacement.enabled || !hasUnprocessedLotInventory()
            ? null
            : { completed: [] };
    completedBoardCount = 0;
    productionStartBoardCount = 0;
    document.getElementById("boardCount").textContent =
        "Boards completed: " + completedBoardCount;
    clearTotalTime();
    activeBoardPlacementCount = placements.length;
    placementIndex = 0;
    matrixTrayPocketIndex = 0;
    renderMatrixTray();
    updateMovingPartVisibility();
    clearPlacedParts();
    state = "moveToPick";

    return {
        success: true,
        message: "Product applied to the machine."
    };
};

window.loadMachineLots = (lot) =>
{
    if(
        !lot ||
        lot.version !== 1 ||
        !Array.isArray(lot.patches) ||
        !Array.isArray(lot.interposers) ||
        (lot.patches.length === 0 && lot.interposers.length === 0) ||
        [...lot.patches, ...lot.interposers].some((part) =>
            !part || !Number.isInteger(part.dff) || part.dff < -255 || part.dff > 255
        )
    )
    {
        return {
            success: false,
            message: "Lot data is incomplete or invalid."
        };
    }

    machineLots.patches = machineLots.patches.concat(
        lot.patches.map((part) => ({ dff: part.dff }))
    );
    machineLots.interposers = machineLots.interposers.concat(
        lot.interposers.map((part) => ({ dff: part.dff }))
    );
    if(
        !currentProduct.selectivePlacement?.enabled &&
        !productionLotReport
    )
    {
        productionLotReport = { completed: [] };
    }
    renderMatrixTray();
    updateLotInventoryStatus();
    return {
        success: true,
        message: "Added " + lot.patches.length + " patches and " +
            lot.interposers.length + " interposers to the machine."
    };
};

window.hasMachineLots = () =>
    machineLots.patches.length > machineLots.patchesProcessed &&
    machineLots.interposers.length > machineLots.interposersProcessed;

function hasUnprocessedLotInventory()
{
    return machineLots.patches.length > machineLots.patchesProcessed ||
        machineLots.interposers.length > machineLots.interposersProcessed;
}

function updateLotInventoryStatus()
{
    document.getElementById("remainingPatches").textContent =
        "Unprocessed patches: " +
        Math.max(0, machineLots.patches.length - machineLots.patchesProcessed);
    document.getElementById("remainingInterposers").textContent =
        "Unprocessed interposers: " +
        Math.max(0, machineLots.interposers.length - machineLots.interposersProcessed);
}

function machineFifoLotsDepleted()
{
    return (
        machineLots.patches.length > 0 &&
        machineLots.patchIndex >= machineLots.patches.length
    ) || (
        machineLots.interposers.length > 0 &&
        machineLots.interposerIndex >= machineLots.interposers.length
    );
}

function beginBoardInMovement()
{
    boardGroup.position.set(
        BOARD_ENTRY_X,
        0,
        0
    );
    liftPlatform.position.y = LIFT_PLATFORM_DOWN_Y;

    for(const clamp of lockClamps)
    {
        clamp.position.y = clampOpenY;
        clamp.visible = false;
    }

    placementIndex = 0;
    activeBoardPlacementCount = getCurrentBoardPlacementCount();
    carried = false;
    state = "moveToPick";
    boardAction = "movingIn";
}

window.boardIn = () =>
{
    if(boardAction !== "outside" || machineRunning)
    {
        console.warn("Board In is only available when the board is outside.");
        return;
    }

    if(
        !currentProduct.selectivePlacement?.enabled &&
        productionComponentLimit !== null &&
        productionComponentsPlaced >= productionComponentLimit
    )
    {
        console.warn("The requested component count is complete.");
        return;
    }

    adjustRailsToBoard();
    boardAction = "adjustingRailsIn";
};

window.boardOut = () =>
{
    if(boardAction !== "ready")
    {
        console.warn("Board Out is only available after the board is locked in place.");
        return;
    }

    if(machineRunning || carried || state !== "moveToPick")
    {
        console.warn("Stop or finish the placement cycle before moving the board out.");
        return;
    }

    boardAction = "unlocking";
};

window.startMachine = () =>
{
    if(boardAction !== "ready")
    {
        console.warn("Move the board in and lock it before starting the machine.");
        return;
    }

    if(placementIndex >= activeBoardPlacementCount)
    {
        console.warn("All placement positions on this board are complete.");
        return;
    }

    if(
        !currentProduct.selectivePlacement?.enabled &&
        productionComponentLimit !== null &&
        productionComponentsPlaced >= productionComponentLimit
    )
    {
        console.warn("The requested component count is complete.");
        return;
    }

    if(
        currentProduct.selectivePlacement?.enabled &&
        (
            (
                machineLots.patches.length <= machineLots.patchIndex &&
                !selectiveRunHasPatches(selectiveProductionRun)
            ) ||
            (
                machineLots.interposers.length <= machineLots.interposerIndex &&
                !selectiveRunHasInterposer(selectiveProductionRun)
            )
        )
    )
    {
        console.warn("Patch and interposer lots are not loaded or are empty.");
        return;
    }

    if(
        !currentProduct.selectivePlacement?.enabled &&
        machineFifoLotsDepleted()
    )
    {
        console.warn("The patch lot is empty. Load more lots to continue.");
        return;
    }

    if(
        currentProduct.selectivePlacement?.enabled &&
        !selectiveProductionRun
    )
    {
        selectiveProductionRun = createSelectiveProductionRun();
        updateSelectiveBufferControl();
        activeBoardPlacementCount = getCurrentBoardPlacementCount();
        renderMatrixTray();
    }

    if(
        !selectiveProductionRun &&
        matrixTraySettings().enabled &&
        matrixTrayPocketIndex >= matrixTrayCapacity()
    )
    {
        updateTrayCycleButton();
        console.warn("The matrix tray is empty. Cycle the tray before continuing.");
        return;
    }

    adjustRailsToBoard();
    machineRunning = true;
    updateTrayCycleButton();
};

window.startProduction = () =>
{
    if(productionRunning)
    {
        return;
    }

    if(placements.length === 0)
    {
        console.warn("Add at least one placement before starting production.");
        return;
    }

    productionComponentsPlaced = 0;
    const selectiveEnabled = Boolean(currentProduct.selectivePlacement?.enabled);
    const limitInput = document.getElementById("productionBoardLimit");
    if(selectiveEnabled)
    {
        productionLotReport = null;
        fifoLotCycle = null;
        if(
            (
                machineLots.patches.length <= machineLots.patchIndex &&
                !selectiveRunHasPatches(selectiveProductionRun)
            ) ||
            (
                machineLots.interposers.length <= machineLots.interposerIndex &&
                !selectiveRunHasInterposer(selectiveProductionRun)
            )
        )
        {
            console.warn("Patch and interposer lots are not loaded or are empty.");
            return;
        }
        productionBoardLimit = null;
        if(!selectiveProductionRun)
        {
            selectiveProductionRun = createSelectiveProductionRun();
            updateSelectiveBufferControl();
            renderMatrixTray();
        }
        if(placementIndex === 0)
        {
            activeBoardPlacementCount = getCurrentBoardPlacementCount();
        }
    }
    else
    {
        productionLotReport = hasUnprocessedLotInventory()
            ? { completed: [] }
            : null;
        fifoLotCycle = null;
        if(machineFifoLotsDepleted())
        {
            console.warn("The patch lot is empty. Load more lots to continue.");
            return;
        }
        selectiveProductionRun = null;
        const limitValue = limitInput.value.trim();
        productionBoardLimit = limitValue === "" ? null : Number(limitValue);
        if(
            productionBoardLimit !== null &&
            (!Number.isInteger(productionBoardLimit) || productionBoardLimit < 1)
        )
        {
            productionBoardLimit = null;
            console.warn("Enter a positive whole number for the production board limit.");
            limitInput.focus();
            return;
        }
    }

    productionStartBoardCount = completedBoardCount;
    startTotalTime();
    productionRunning = true;
    updateProductionController();
};

let productionBoardLimitTimer = null;

function applyProductionBoardLimit(input)
{
    const limitValue = input.value.trim();
    const nextLimit = limitValue === "" ? null : Number(limitValue);
    if(nextLimit !== null && (!Number.isInteger(nextLimit) || nextLimit < 1))
    {
        console.warn("Enter a positive whole number for the production board limit.");
        return false;
    }

    productionBoardLimit = nextLimit;
    updateProductionController();
    return true;
}

const productionBoardLimitInput = document.getElementById("productionBoardLimit");
productionBoardLimitInput.addEventListener("input", () =>
{
    clearTimeout(productionBoardLimitTimer);
    productionBoardLimitTimer = setTimeout(() =>
    {
        applyProductionBoardLimit(productionBoardLimitInput);
    }, 800);
});
productionBoardLimitInput.addEventListener("change", () =>
{
    clearTimeout(productionBoardLimitTimer);
    applyProductionBoardLimit(productionBoardLimitInput);
});

const beamMovementSpeedInput = document.getElementById("beamMovementSpeed");
beamMovementSpeedInput.addEventListener("input", () =>
{
    beamMovementSpeedPercent = Number(beamMovementSpeedInput.value);
});

const pickPlaceSpeedInput = document.getElementById("pickPlaceSpeed");
pickPlaceSpeedInput.addEventListener("input", () =>
{
    pickPlaceSpeedPercent = Number(pickPlaceSpeedInput.value);
});

const boardTransferSpeedInput = document.getElementById("boardTransferSpeed");
boardTransferSpeedInput.addEventListener("input", () =>
{
    const speedPercent = Number(boardTransferSpeedInput.value);
    boardTransferSpeed = BOARD_CONVEYOR_SPEED * speedPercent / 100;
});

const useSelectedBufferLocationsInput =
    document.getElementById("useSelectedBufferLocations");
useSelectedBufferLocationsInput.addEventListener("change", () =>
{
    if(selectiveProductionRun)
    {
        updateSelectiveBufferControl();
        return;
    }
    useSelectedBufferLocations = useSelectedBufferLocationsInput.checked;
    renderMatrixTray();
});

document.getElementById("maxSpeedButton").addEventListener("click", () =>
{
    for(const input of [
        beamMovementSpeedInput,
        pickPlaceSpeedInput,
        boardTransferSpeedInput
    ])
    {
        input.value = input.max;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    }
});

window.stopMachine = () =>
{
    productionRunning = false;
    machineRunning = false;
    stopTotalTime();
    updateTrayCycleButton();
};

window.cycleTray = () =>
{
    if(
        !matrixTraySettings().enabled ||
        matrixTrayPocketIndex < matrixTrayCapacity()
    )
    {
        return;
    }
    matrixTrayPocketIndex = 0;
    updateMatrixTrayParts();
    updateTrayCycleButton();
    if(
        !machineRunning && boardAction === "ready" &&
        placementIndex < activeBoardPlacementCount
    )
    {
        machineRunning = true;
    }
};

window.setTopView = () =>
{
	console.log("setTopView - current view : " + viewMode);
	if (viewMode == "top")
	{
		targetTopAngle += Math.PI;
	}
    viewMode = "top";
};

window.setProductionView = (options = {}) =>
{
	console.log("setProductionView - current view : " + viewMode);
    if(options.preset)
    {
        productionViewIndex = 0;
        productionRadius = PRESET_PRODUCTION_RADIUS;
    }
	else if (viewMode == "production")
	{
		productionViewIndex++;

        if(productionViewIndex >= 4)
        {
            productionViewIndex = 0;
        }
	}
    viewMode = "production";
};

////////////////////////////////////////////////////////
// MACHINE CYCLE
////////////////////////////////////////////////////////

function machineCycle(deltaTime)
{
    const beamAdjustment =
        1 - Math.pow(0.9, deltaTime * 60 * beamMovementSpeedPercent / 100);
    const pickPlaceAdjustment =
        1 - Math.pow(0.9, deltaTime * 60 * pickPlaceSpeedPercent / 100);

    // stop if all placements are done
    if(placementIndex >= activeBoardPlacementCount) {
        console.log("all placements are done");
        machineRunning = false;
        updateTrayCycleButton();
        return;
    }
    
    const selectiveRun = selectiveProductionRun;
    let selectiveAction = null;
    if(selectiveRun)
    {
        if(!selectiveRun.cycle)
        {
            const interposer = machineLots.interposers[machineLots.interposerIndex];
            if(!interposer)
            {
                machineRunning = false;
                console.warn("The interposer lot is empty. Load more lots to continue.");
                return;
            }
            selectiveRun.cycle = {
                interposer: createSelectivePart(
                    currentProduct.selectivePlacement.interposerCategories,
                    interposer
                ),
                action: null
            };
            machineLots.interposerIndex++;
        }
        if(!selectiveRun.cycle.action)
        {
            selectiveRun.cycle.action = getSelectiveAction(selectiveRun);
        }
        selectiveAction = selectiveRun.cycle.action;
        if(!selectiveAction)
        {
            machineRunning = false;
            console.error("Selective Placement has no patch available for the remaining placement.");
            return;
        }
    }
    else if(
        machineFifoLotsDepleted() &&
        !carried
    )
    {
        machineRunning = false;
        console.warn("The patch lot is empty. Load more lots to continue.");
        return;
    }

    const tray = matrixTraySettings();
    if(
        !selectiveRun &&
        tray.enabled && matrixTrayPocketIndex >= matrixTrayCapacity() &&
        !carried
    )
    {
        machineRunning = false;
        updateTrayCycleButton();
        return;
    }
    const pick = selectiveAction
        ? getSelectiveTrayPosition(selectiveAction.source)
        : tray.enabled
            ? worldMatrixTrayPocketPosition(matrixTrayPocketIndex, tray)
            : { x: 0, z: -20 };

    const target = placements[placementIndex];

    const destination = selectiveAction &&
        selectiveAction.destination.type === "buffer"
        ? getSelectiveTrayPosition(selectiveAction.destination)
        : null;
    const placeX = destination ? destination.x : target[0];
    const placeZ = destination ? destination.z : target[1];

    ////////////////////////////////////////////////////
    // MOVE TO PICK
    ////////////////////////////////////////////////////

    if(state === "moveToPick")
    {
        gantry.position.x +=
            (pick.x - gantry.position.x) * beamAdjustment;

        gantry.position.z +=
            (pick.z - gantry.position.z) * beamAdjustment;

        if(
            Math.abs(gantry.position.x - pick.x) < 0.2 &&
            Math.abs(gantry.position.z - pick.z) < 0.2
        )
        {
            state = "pick";
        }
    }

    ////////////////////////////////////////////////////
    // PICK
    ////////////////////////////////////////////////////

    else if(state === "pick")
    {
        nozzle.scale.y +=
            (2 - nozzle.scale.y) * pickPlaceAdjustment;

        if(nozzle.scale.y > 1.95)
        {
            carried = true;
            if(selectiveAction)
            {
                takeSelectivePatch(selectiveRun, selectiveAction);
            }
            else if(tray.enabled)
            {
                matrixTrayPocketIndex++;
                updateMatrixTrayParts();
                updateTrayCycleButton();
            }
            if(!selectiveAction)
            {
                const selective = currentProduct.selectivePlacement || {};
                const patch = machineLots.patches[machineLots.patchIndex];
                const interposer = machineLots.interposers[machineLots.interposerIndex];
                fifoLotCycle = null;
                if(patch || interposer)
                {
                    fifoLotCycle = {
                        patch: patch
                            ? createSelectivePart(selective.patchCategories || [], patch)
                            : null,
                        interposer: interposer
                            ? createSelectivePart(selective.interposerCategories || [], interposer)
                            : null
                    };
                    if(patch)
                    {
                        machineLots.patchIndex++;
                    }
                    if(interposer)
                    {
                        machineLots.interposerIndex++;
                    }
                }
                updateMatrixTrayParts();
            }
            state = "moveToPlace";
        }
    }

    ////////////////////////////////////////////////////
    // MOVE TO PLACE
    ////////////////////////////////////////////////////

    else if(state === "moveToPlace")
    {
        nozzle.scale.y +=
            (1 - nozzle.scale.y) * pickPlaceAdjustment;

        gantry.position.x +=
            (placeX - gantry.position.x) * beamAdjustment;

        gantry.position.z +=
            (placeZ - gantry.position.z) * beamAdjustment;

        if(
            Math.abs(gantry.position.x - placeX) < 0.2 &&
            Math.abs(gantry.position.z - placeZ) < 0.2
        )
        {
            state = "place";
        }
    }

    ////////////////////////////////////////////////////
    // PLACE
    ////////////////////////////////////////////////////

    else if(state === "place")
    {
        nozzle.scale.y +=
            (2 - nozzle.scale.y) * pickPlaceAdjustment;

        if(nozzle.scale.y > 1.95)
        {
            if(selectiveAction && selectiveAction.destination.type === "buffer")
            {
                placeSelectivePatchInBuffer(selectiveRun, selectiveAction);
                carried = false;
                state = "moveToPick";
                movingPart.position.set(0, 2, -20);
                return;
            }

            const placed =
                createPart(
                    0x00ffff,
                    boardGroup,
                    currentProduct.component
                );

            placed.position.set(
                placeX,
                2 + currentProduct.component.height / 2,
                placeZ
            );

            placedParts.push(
                placed
            );

            if(
                placedParts.length > 50
            )
            {
                const oldestPart = placedParts.shift();
                boardGroup.remove(oldestPart);
                oldestPart.geometry.dispose();
                oldestPart.material.dispose();
            }

            scene.remove(
                movingPart
            );

            movingPart =
                createPart(0xffffff, scene, currentProduct.component);

            carried = false;

            placementIndex++;
            if(selectiveRun)
            {
                selectiveRun.completed.push(createSelectiveProductionPair(
                    selectiveAction.patch,
                    selectiveRun.cycle.interposer
                ));
                machineLots.patchesProcessed++;
                machineLots.interposersProcessed++;
                selectiveRun.cycle = null;
            }
            else
            {
                productionComponentsPlaced++;
                if(fifoLotCycle)
                {
                    if(productionLotReport)
                    {
                        productionLotReport.completed.push({
                            patch: fifoLotCycle.patch,
                            interposer: fifoLotCycle.interposer,
                            avoidingPriority: null,
                            lotMode: "FIFO"
                        });
                    }
                    if(fifoLotCycle.patch)
                    {
                        machineLots.patchesProcessed++;
                    }
                    if(fifoLotCycle.interposer)
                    {
                        machineLots.interposersProcessed++;
                    }
                    fifoLotCycle = null;
                }
            }
            updateLotInventoryStatus();

            state = "moveToPick";

            // stop if all placements are done
            if(
                placementIndex >= activeBoardPlacementCount ||
                (!selectiveRun && tray.enabled &&
                 matrixTrayPocketIndex >= matrixTrayCapacity()) ||
                (!selectiveRun &&
                 machineFifoLotsDepleted())
            ) {
                machineRunning = false;
            }
            updateTrayCycleButton();
        }
    }

    ////////////////////////////////////////////////////
    // PART FOLLOWS HEAD
    ////////////////////////////////////////////////////

    if(carried)
    {
        movingPart.position.set(
            gantry.position.x,
            6,
            gantry.position.z
        );
    }
    else
    {
        movingPart.position.set(
            0,
            2,
            -20
        );
    }
}

function updateRailAdjustment(deltaTime)
{
    const adjustment = 1 - Math.exp(-5 * deltaTime);
    railSideOffset +=
        (targetRailSideOffset - railSideOffset) * adjustment;

    if(Math.abs(targetRailSideOffset - railSideOffset) < 0.001)
    {
        railSideOffset = targetRailSideOffset;
    }

    rail1.position.z = -railSideOffset;
    rail2.position.z = railSideOffset;

    for(const tread of beltTreads)
    {
        tread.mesh.position.z = tread.side * railSideOffset;
    }

    for(const roller of conveyorRollers)
    {
        roller.mesh.position.z = roller.side * railSideOffset;
    }
}

function updateConveyorBelts(deltaTime, direction)
{
    const beltDistance =
        direction *
        boardTransferSpeed *
        deltaTime;

    for(const tread of beltTreads)
    {
        tread.distance =
            ((tread.distance + beltDistance) % beltLoopLength +
            beltLoopLength) %
            beltLoopLength;

        const point = getBeltPoint(tread.distance);

        tread.mesh.position.set(
            point.x,
            point.y,
            tread.side * railSideOffset
        );
        tread.mesh.rotation.z = point.angle;
    }

    const rollerRotation =
        -direction *
        boardTransferSpeed /
        BELT_RADIUS *
        deltaTime;

    for(const roller of conveyorRollers)
    {
        roller.mesh.rotation.z += rollerRotation;
    }
}

function updateLift(deltaTime, direction)
{
    liftPlatform.position.y = THREE.MathUtils.clamp(
        liftPlatform.position.y +
            direction * BOARD_LIFT_SPEED * deltaTime,
        LIFT_PLATFORM_DOWN_Y,
        LIFT_PLATFORM_UP_Y
    );

    boardGroup.position.y = Math.max(
        0,
        liftPlatform.position.y +
            LIFT_PLATFORM_HEIGHT / 2 -
            BOARD_BOTTOM_LOCAL_Y
    );
}

function clearPlacedParts()
{
    while(placedParts.length > 0)
    {
        const part = placedParts.pop();
        boardGroup.remove(part);
        part.geometry.dispose();
        part.material.dispose();
    }
}

function updateBoardTransport(deltaTime)
{
    if(boardAction === "adjustingRailsIn")
    {
        if(railSideOffset === targetRailSideOffset)
        {
            beginBoardInMovement();
        }
    }
    else if(boardAction === "movingIn")
    {
        updateConveyorBelts(deltaTime, 1);

        boardGroup.position.x = Math.min(
            BOARD_CENTER_X,
            boardGroup.position.x +
                boardTransferSpeed * deltaTime
        );

        if(boardGroup.position.x >= BOARD_CENTER_X)
        {
            boardGroup.position.x = BOARD_CENTER_X;
            boardAction = "lifting";
        }
    }
    else if(boardAction === "lifting")
    {
        updateLift(deltaTime, 1);

        if(liftPlatform.position.y >= LIFT_PLATFORM_UP_Y)
        {
            liftPlatform.position.y = LIFT_PLATFORM_UP_Y;
            boardGroup.position.y =
                LIFT_PLATFORM_UP_Y +
                LIFT_PLATFORM_HEIGHT / 2 -
                BOARD_BOTTOM_LOCAL_Y;

            for(const clamp of lockClamps)
            {
                clamp.visible = true;
            }

            boardAction = "locking";
        }
    }
    else if(boardAction === "locking")
    {
        let allClampsLocked = true;

        for(const clamp of lockClamps)
        {
            clamp.position.y = Math.max(
                clampLockedY,
                clamp.position.y - BOARD_LIFT_SPEED * deltaTime
            );

            if(clamp.position.y > clampLockedY)
            {
                allClampsLocked = false;
            }
        }

        if(allClampsLocked)
        {
            boardAction = "ready";
        }
    }
    else if(boardAction === "unlocking")
    {
        let allClampsOpen = true;

        for(const clamp of lockClamps)
        {
            clamp.position.y = Math.min(
                clampOpenY,
                clamp.position.y + BOARD_LIFT_SPEED * deltaTime
            );

            if(clamp.position.y < clampOpenY)
            {
                allClampsOpen = false;
            }
        }

        if(allClampsOpen)
        {
            for(const clamp of lockClamps)
            {
                clamp.visible = false;
            }

            boardAction = "lowering";
        }
    }
    else if(boardAction === "lowering")
    {
        updateLift(deltaTime, -1);

        if(liftPlatform.position.y <= LIFT_PLATFORM_DOWN_Y)
        {
            liftPlatform.position.y = LIFT_PLATFORM_DOWN_Y;
            boardGroup.position.y = 0;
            boardAction = "movingOut";
        }
    }
    else if(boardAction === "movingOut")
    {
        let showFifoReport = false;
        updateConveyorBelts(deltaTime, -1);

        boardGroup.position.x = Math.min(
            BOARD_EXIT_X,
            boardGroup.position.x +
                boardTransferSpeed * deltaTime
        );

        if(boardGroup.position.x >= BOARD_EXIT_X)
        {
            boardGroup.position.x = BOARD_EXIT_X;
            if(
                placementIndex >= activeBoardPlacementCount &&
                activeBoardPlacementCount > 0
            )
            {
                completedBoardCount++;
                document.getElementById("boardCount").textContent =
                    "Boards completed: " + completedBoardCount;
                if(
                    !selectiveProductionRun &&
                    (
                        (
                            productionBoardLimit !== null &&
                            completedBoardCount - productionStartBoardCount >= productionBoardLimit
                        ) ||
                        (
                            productionComponentLimit !== null &&
                            productionComponentsPlaced >= productionComponentLimit
                        )
                    )
                )
                {
                    productionRunning = false;
                    stopTotalTime();
                    showFifoReport = true;
                }
            }
            clearPlacedParts();
            placementIndex = 0;
            carried = false;
            state = "moveToPick";
            boardAction = "outside";
            if(
                productionComponentLimit !== null &&
                productionComponentsPlaced >= productionComponentLimit
            )
            {
                showFifoReport = true;
            }
            if(showFifoReport && !selectiveProductionRun)
            {
                finishFifoLotReport();
            }
            if(
                selectiveProductionRun &&
                selectiveProductionRun.completed.length >= selectiveProductionPlacementCount
            )
            {
                finishSelectiveProduction();
            }
        }
    }
}

function updateProductionController()
{
    if(!productionRunning)
    {
        return;
    }

    if(selectiveProductionRun)
    {
        if(selectiveProductionRun.completed.length >= selectiveProductionPlacementCount)
        {
            if(boardAction === "outside")
            {
                finishSelectiveProduction();
            }
            else if(boardAction === "ready" && !machineRunning && !carried)
            {
                window.boardOut();
            }
            return;
        }
    }

    const boardsCompletedThisRun =
        completedBoardCount - productionStartBoardCount;
    if(
        !selectiveProductionRun &&
        (
            (
                productionBoardLimit !== null &&
                boardsCompletedThisRun >= productionBoardLimit
            ) ||
            (
                productionComponentLimit !== null &&
                productionComponentsPlaced >= productionComponentLimit
            )
        )
    )
    {
        if(boardAction === "outside")
        {
            productionRunning = false;
            stopTotalTime();
        }
        else if(boardAction === "ready" && !machineRunning && !carried)
        {
            productionRunning = false;
            stopTotalTime();
            window.boardOut();
        }
        return;
    }

    if(boardAction === "outside")
    {
        window.boardIn();
        return;
    }

    if(boardAction !== "ready")
    {
        return;
    }

    if(placementIndex >= activeBoardPlacementCount)
    {
        window.boardOut();
        return;
    }

    if(
        matrixTraySettings().enabled &&
        matrixTrayPocketIndex >= matrixTrayCapacity()
    )
    {
        matrixTrayPocketIndex = 0;
        updateMatrixTrayParts();
    }

    if(!machineRunning)
    {
        machineRunning = true;
        updateTrayCycleButton();
    }
}

////////////////////////////////////////////////////////
// ANIMATION
////////////////////////////////////////////////////////

function animate()
{
    requestAnimationFrame(
        animate
    );

    const deltaTime = Math.min(
        clock.getDelta(),
        0.05
    );

    updateTotalTime();
    updateRailAdjustment(deltaTime);
    updateBoardTransport(deltaTime);

    if(machineRunning)
    {
        machineCycle(deltaTime);
    }
    updateProductionController();
    updateMovingPartVisibility();

    if(viewMode === "top")
    {
		topAngle += (targetTopAngle - topAngle) * 0.05;
		camera.position.set(0, 70, 0);
		camera.up.set(Math.sin(topAngle), 0, Math.cos(topAngle));
		
		camera.lookAt(0,0,0);
    }
    else
    {
		
		const angle =
			productionViewIndex *
			productionAngleStep;
		
		const radius = productionRadius;

		const targetX =
			Math.sin(angle) * radius;

		const targetZ =
		   -Math.cos(angle) * radius;

		camera.position.x +=
			(targetX - camera.position.x) * 0.05;

		camera.position.y +=
			(18 - camera.position.y) * 0.05;

		camera.position.z +=
			(targetZ - camera.position.z) * 0.05;
		
		/*	
		const targetX =
			Math.cos(productionPitch) *
			Math.sin(productionYaw) *
			productionRadius;

		const targetY =
			Math.sin(productionPitch) *
			productionRadius;

		const targetZ =
			Math.cos(productionPitch) *
			Math.cos(productionYaw) *
			productionRadius;

		camera.position.x +=
			(targetX - camera.position.x) * 0.1;

		camera.position.y +=
			(targetY - camera.position.y) * 0.1;

		camera.position.z +=
			(targetZ - camera.position.z) * 0.1;
        */

		camera.up.set(0, 1, 0);
		camera.lookAt(
			0,
			5,
			0
		);

    }

    const cameraInfo = document.getElementById("cameraInfo");
    const rotation = camera.rotation;
    cameraInfo.innerHTML =
        "pos : (" +
        camera.position.x.toFixed(2) + ", " +
        camera.position.y.toFixed(2) + ", " +
        camera.position.z.toFixed(2) + ")<br>" +
        "rot : (" +
        THREE.MathUtils.radToDeg(rotation.x).toFixed(2) + ", " +
        THREE.MathUtils.radToDeg(rotation.y).toFixed(2) + ", " +
        THREE.MathUtils.radToDeg(rotation.z).toFixed(2) + ")";

    renderer.render(
        scene,
        camera
    );
}

animate();

document.getElementById("closeSelectiveProductionReport").addEventListener("click", () =>
{
    document.getElementById("selectiveProductionReport").close();
});

document.addEventListener("keydown", (event) =>
{
    if(event.key.toLowerCase() === "p")
    {
        setProductionView();
    }
});

////////////////////////////////////////////////////////
// RESIZE
////////////////////////////////////////////////////////

window.addEventListener(
    "resize",
    () =>
    {
        camera.aspect =
            window.innerWidth /
            window.innerHeight;

        camera.updateProjectionMatrix();

        renderer.setSize(
            window.innerWidth,
            window.innerHeight
        );
    }
);


window.addEventListener("wheel", (event) =>
{
    if(
        viewMode !== "production" ||
        document.getElementById("selectiveProductionReport").open
    )
    {
        return;
    }

    if(event.deltaY > 0)
    {
        productionRadius += 2;
    }
    else
    {
        productionRadius -= 2;
    }

    productionRadius = Math.max(
        PRODUCTION_MIN_RADIUS,
        Math.min(
            PRODUCTION_MAX_RADIUS,
            productionRadius
        )
    );

    console.log(
        "Production Zoom: " +
        productionRadius
    );
});

window.addEventListener("mousedown", (e) =>
{
    if(viewMode !== "production")
        return;

    if(trayPointerDown)
        return;

    if(e.button === 0)
        mouseDown = true;
});

window.addEventListener("mouseup", () =>
{
    mouseDown = false;
});

window.addEventListener("mousemove", (e) =>
{
    if(viewMode !== "production")
        return;

    if(trayPointerDown || trayDrag)
        return;

    if(!mouseDown)
        return;

    productionYaw +=
        e.movementX * 0.01;

    productionPitch -=
        e.movementY * 0.01;

    productionPitch =
        Math.max(
            0.1,
            Math.min(
                1.2,
                productionPitch
            )
        );
});
