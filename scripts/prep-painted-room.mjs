// Turn an approved one-story room painting into its runtime WebP (src/art/rooms/<name>.webp).
// Usage: node scripts/prep-painted-room.mjs <name> <master.png> [review.png]     (Node 22 and Chrome)
//
// To add a room: trace its spec below in master pixels, run this, and copy the printed block into
// PAINTED_ROOMS in src/interior/paintedRoom.ts. The painting is cut along `outline` (so its painted
// sea goes), the `windows` are punched clear for the live ocean, and it is resampled so that the
// hull (hull[0]..hull[1]) is exactly the room's width, with the `walk` row on the room's floor.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A rounded rectangle as a polygon (master px); r is each corner's radius: top left, top right, bottom right, bottom left. */
const rrect = (x0, y0, x1, y1, r, n = 10) => {
  const pts = [];
  const arc = (cx, cy, rad, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI / 2) * (i / n); pts.push([Math.round(cx + rad * Math.cos(a)), Math.round(cy + rad * Math.sin(a))]); } };
  arc(x0 + r[0], y0 + r[0], r[0], Math.PI);
  arc(x1 - r[1], y0 + r[1], r[1], Math.PI * 1.5);
  arc(x1 - r[2], y1 - r[2], r[2], 0);
  arc(x0 + r[3], y1 - r[3], r[3], Math.PI / 2);
  return pts;
};

const ROOMS = {
  lab: {
    cells: 1,
    hull: [63, 1258],
    walk: 790,
    /** Master px per room unit, up and down. Near the sideways scale (3.73), so circles stay round. */
    rise: 3.5,
    outline: [
      // The hull (traced a pixel or two inside its dark edge), then the two port collars on its sides.
      'M160 154 L1160 154 Q1190 155 1206 178 Q1220 200 1227 224 Q1248 252 1254 290 Q1257 305 1257 335'
      + ' L1256 795 Q1256 826 1235 848 Q1220 858 1185 858 L135 858 Q100 858 86 845 Q67 826 65 795'
      + ' L66 335 Q68 290 76 265 L96 220 Q104 196 116 181 Q135 156 160 154 Z',
      'M66 424 Q44 424 30 448 Q17 474 17 531 Q17 590 30 615 Q44 639 66 640 Z',
      'M1255 424 Q1278 424 1292 448 Q1305 474 1305 531 Q1305 590 1292 615 Q1278 639 1255 640 Z',
    ],
    windows: [[310, 474, 36], [1046, 475, 36]],
    /** Master points the runtime needs in room units: lamps, then one sea light per window. */
    points: { ceilingLamp: [683, 318], deskLamp: [540, 512], windowLeft: [310, 474], windowRight: [1046, 475], plotter: [915, 578] },
  },
  filter: {
    cells: 1,
    hull: [61, 1274],
    walk: 785,
    rise: 3.5,
    outline: [
      'M160 149 L1160 149 Q1200 152 1226 176 Q1250 200 1262 232 Q1272 265 1273 315 L1273 793 Q1272 815 1260 827 Q1245 842 1205 843'
      + ' L120 843 Q90 843 76 829 Q63 815 62 793 L62 322 Q63 265 77 224 Q92 188 122 164 Q140 150 160 149 Z',
      'M63 445 Q52 447 49 462 L49 575 Q52 590 63 592 Z',
      'M1272 437 Q1290 445 1293 462 L1293 575 Q1290 590 1272 592 Z',
    ],
    windows: [[672, 371, 35]],
    points: { ceilingLamp: [671, 268], window: [672, 371], gaugeLamp: [710, 501], leftTop: [407, 440], leftBed: [407, 590], rightTop: [940, 440], rightBed: [940, 590] },
  },
  workshop: {
    cells: 2,
    hull: [98, 1687],
    walk: 568,
    /** Lower than the others: it keeps this wide painting's sideways stretch to 7%. */
    rise: 2.65,
    outline: [
      'M262 70 L1540 71 Q1582 77 1611 100 Q1641 126 1659 163 Q1678 205 1684 262 L1686 540 Q1686 575 1670 598 Q1650 618 1620 620'
      + ' L170 621 Q135 618 118 602 Q99 580 98 540 L99 254 Q102 215 112 186 Q126 152 152 128 Q180 98 205 83 Q232 70 262 70 Z',
      'M100 278 Q82 280 73 303 Q66 325 66 355 Q66 395 72 412 Q82 433 100 436 Z',
      'M1685 278 Q1704 280 1712 303 Q1722 325 1722 355 Q1722 400 1716 420 Q1705 436 1685 438 Z',
    ],
    windows: [[555, 305, 32], [1216, 305, 32]],
    points: { ceilingLamp: [910, 185], leftLamp: [772, 285], rightLamp: [1015, 283], windowLeft: [555, 305], windowRight: [1216, 305], spark: [900, 412] },
  },
  press: {
    cells: 2,
    hull: [73, 1740],
    walk: 566,
    rise: 2.6,
    outline: [
      'M200 65 L1610 65 C1688 68 1736 125 1737 205 L1737 535 C1737 590 1700 615 1645 615'
      + ' L170 615 C112 615 76 590 76 535 L76 205 C78 122 128 68 200 65 Z',
      'M74 275 Q52 278 47 310 Q43 350 47 395 Q55 425 74 428 Z',
      'M1739 273 Q1760 276 1762 310 Q1764 360 1755 400 Q1750 424 1739 425 Z',
    ],
    windows: [[479, 297, 29], [1207, 297, 29]],
    /** What the game moves is painted out (from a plain patch of the same painting) and kept beside it. */
    fills: [
      // The ram, between its two cylinders, and the finished stack in the rack.
      { to: [676, 338, 289, 60], from: [676, 401, 289, 27], feather: 4 },
      { to: [1310, 305, 267, 200], from: [1316, 244, 124, 62], feather: 14 },
    ],
    parts: {
      ram: [[676, 339], [964, 339], [964, 397], [676, 397]],
      plate: [[1311, 319], [1486, 318], [1571, 339], [1571, 355], [1350, 355], [1311, 335]],
    },
    points: { leftLamp: [343, 232], rightLamp: [1214, 232], windowLeft: [479, 297], windowRight: [1207, 297], rodLeft: [716, 339], rodRight: [924, 339], anvil: [820, 437], rack: [1311, 505] },
  },
  farm: {
    cells: 2,
    hull: [78, 1713],
    walk: 583,
    rise: 2.7,
    outline: [
      'M200 62 L1595 62 C1668 65 1710 122 1710 205 L1710 550 C1710 606 1674 634 1620 634'
      + ' L170 634 C116 634 81 606 81 550 L81 205 C84 122 125 65 200 62 Z',
      'M79 285 Q56 288 51 320 Q48 360 52 400 Q58 426 79 428 Z',
      'M1712 283 Q1732 286 1737 320 Q1740 360 1736 400 Q1732 425 1712 427 Z',
    ],
    windows: [[294, 218, 30], [1489, 218, 30]],
    fills: [{ to: [1473, 429, 88, 28], from: [1474, 411, 86, 16] }],
    parts: { harvest: [[1476, 440], [1497, 435], [1512, 431], [1529, 434], [1546, 439], [1560, 455], [1480, 456]] },
    points: { lamp1: [498, 205], lamp2: [899, 205], lamp3: [1257, 205], windowLeft: [294, 218], windowRight: [1489, 218], progress: [208, 418], tray: [1518, 456] },
  },
  storage: {
    cells: 1,
    hull: [83, 1455],
    walk: 750,
    /** 10% taller than wide-uniform (3.58): the painting is 1.9:1, a cell about 1.6:1. */
    rise: 3.95,
    outline: [
      'M200 115 L1330 115 C1410 118 1454 170 1455 250 L1455 700 C1455 780 1410 826 1330 828'
      + ' L210 828 C130 826 84 780 83 700 L83 250 C84 170 128 118 200 115 Z',
      'M84 372 Q56 374 42 398 Q33 430 35 462 Q38 500 56 518 Q68 530 84 532 Z',
      'M1454 372 Q1478 374 1490 398 Q1496 430 1494 462 Q1490 500 1476 518 Q1466 530 1454 532 Z',
    ],
    windows: [[468, 282, 31], [1056, 282, 31]],
    points: {
      lampLeft: [290, 262], lampRight: [1232, 262], windowLeft: [468, 282], windowRight: [1056, 282],
      // Crate slots, bottom middle of each: the racks' four shelves, then the three crates on each.
      shelf0: [460, 346], shelf1: [460, 436], shelf2: [460, 530], shelf3: [460, 628], rackLeftEdge: [330, 0], rackRightEdge: [590, 0], rack2Left: [915, 0], rack2Right: [1205, 0],
      ceilHatchBottom: [770, 252], floorHatchTop: [770, 716],
    },
  },
  sorter: {
    cells: 1,
    hull: [125, 1413],
    walk: 720,
    rise: 4.0,
    outline: [
      'M215 120 L1315 120 C1372 122 1408 168 1411 232 L1413 690 C1412 760 1375 798 1310 800'
      + ' L225 800 C160 798 126 760 125 690 L125 230 C126 165 160 123 215 120 Z',
      'M126 385 Q92 386 72 405 Q56 435 56 468 Q58 520 78 540 Q100 551 126 552 Z',
      'M1412 378 Q1448 380 1466 402 Q1480 435 1480 468 Q1476 515 1458 536 Q1440 548 1412 549 Z',
    ],
    windows: [[185, 295, 20, 42], [1350, 295, 20, 42]],
    points: {
      lamp1: [443, 290], lamp2: [575, 290], lamp3: [958, 290], lamp4: [1085, 290], windowLeft: [185, 295], windowRight: [1350, 295],
      row0: [0, 415], row1: [0, 538], row2: [0, 660], col0: [315, 0], col1: [447, 0], col2: [578, 0], col3: [957, 0], col4: [1088, 0], col5: [1218, 0],
      ceilHatchBottom: [770, 256], floorHatchTop: [770, 690],
    },
  },
  feeder: {
    // Two decks in one cell (A5-03g): `deck` is the master row of the upper deck's floor, `walk` the lower floor.
    // Above the deck the painting is squeezed to `rise` px per unit, below it to fit the lower deck exactly.
    cells: 1,
    hull: [108, 922],
    deck: 690,
    walk: 1290,
    rise: 2.8,
    outline: [
      'M205 137 L828 137 C885 140 921 190 922 255 L922 1290 C921 1342 885 1371 830 1372 L200 1372 C145 1371 109 1342 108 1290 L108 255 C109 190 145 140 205 137 Z',
    ],
    windows: [[314, 396, 31], [154, 424, 17, 64], [247, 975, 12, 205]],
    points: {
      lamp: [215, 395], windowTop: [315, 395], windowArch: [163, 425], windowSlit: [247, 965],
      hopperTL: [465, 420], hopperBR: [585, 555], mash: [525, 1100], mashEdge: [583, 1100],
    },
  },
  recomp: {
    cells: 2,
    hull: [97, 1696],
    walk: 572,
    rise: 2.5,
    outline: [
      'M200 69 L1590 69 C1665 72 1695 125 1696 200 L1696 520 C1695 595 1660 633 1590 634 L200 634 C130 633 98 595 97 520 L97 200 C98 125 135 72 200 69 Z',
      'M97 290 Q74 293 64 308 Q59 345 64 392 Q74 408 97 411 Z',
      'M1696 288 Q1718 290 1728 308 Q1733 345 1728 392 Q1718 408 1696 411 Z',
    ],
    windows: [[369, 217, 27], [1472, 218, 29]],
    points: { lampA: [436, 232], lampB: [617, 175], lampC: [1197, 150], lampD: [1402, 196], windowLeft: [369, 217], windowRight: [1471, 217], chamber: [1090, 388] },
  },
  works: {
    cells: 2,
    hull: [118, 1676],
    walk: 548,
    rise: 2.44,
    outline: [
      'M240 70 L1555 70 C1635 73 1675 125 1676 205 L1676 495 C1675 570 1640 624 1560 625 L240 625 C165 624 120 575 118 495 L118 205 C120 125 165 73 240 70 Z',
      'M118 290 Q96 292 86 306 Q82 345 86 385 Q96 400 118 405 Z',
      'M1676 288 Q1714 288 1724 304 Q1730 345 1724 385 Q1714 402 1676 405 Z',
    ],
    windows: [[538, 208, 18], [824, 252, 18]],
    points: { lampA: [1022, 125], lampB: [940, 298], windowA: [538, 208], windowB: [824, 252], hatchBottom: [575, 158] },
  },
  junction: {
    cells: 1,
    hull: [86, 1447],
    walk: 740,
    rise: 3.9,
    outline: [
      'M200 120 L1330 120 C1410 123 1446 175 1447 250 L1447 700 C1446 780 1410 833 1335 835 L215 835 C140 833 87 780 86 700 L86 250 C87 175 125 123 200 120 Z',
      'M86 372 Q62 375 49 398 Q42 430 44 462 Q47 500 61 518 Q72 530 86 532 Z',
      'M1447 372 Q1470 374 1482 398 Q1488 430 1486 462 Q1482 500 1468 518 Q1458 530 1447 532 Z',
    ],
    windows: [[470, 283, 27], [1061, 282, 29]],
    points: { lampA: [290, 262], lampB: [400, 280], lampC: [1222, 262], lampD: [1108, 262], windowLeft: [470, 283], windowRight: [1058, 283], ceilHatchBottom: [770, 236], floorHatchTop: [770, 718] },
  },
  // The Moon pool dock (A5-03m): 4x2 cells, the hall on the deck and the open pool below. The painted pool centre goes to 36% of the width (the sub berth) and the water bays are cleared for the live water.
  dock: {
    cells: 4,
    density: 2, // the master is only 1.2 px a unit; 3 would pass 4096 px wide
    hull: [135, 1670],
    xmarks: [[135, 0], [735, 461], [1670, 1280]],
    marks: [[35, 0], [292, 200], [385, 280], [650, 480]],
    walk: 292,
    rise: 1.285,
    outline: [
      'M215 35 L1585 35 C1650 38 1690 90 1692 160 L1692 440 C1700 470 1702 510 1696 545 C1686 590 1660 622 1610 630 L210 630 C160 622 124 590 104 545 C98 510 100 470 110 440 L118 160 C120 90 160 38 215 35 Z',
      'M122 222 Q85 222 78 250 Q76 275 80 292 Q90 300 122 300 Z',
      'M1688 222 Q1722 222 1728 250 Q1730 275 1726 292 Q1715 300 1688 300 Z',
    ],
    holes: [
      [[472, 386], [1012, 386], [1006, 452], [1042, 522], [1052, 660], [405, 660], [418, 562], [452, 470]],
      [[1266, 386], [1436, 386], [1440, 470], [1452, 560], [1458, 660], [1262, 660]],
    ],
    points: { lampA: [192, 160], lampB: [357, 158], lampC: [722, 197], lampD: [1047, 177], lampE: [1607, 160], lampF: [385, 468], console: [375, 215], bayL: [735, 420], bayR: [1350, 420] },
  },
  // The Salvage crane (A5-03l): Crane-L-2 lands on the game's lines with no cut (deck 607, floor 1165, about 2-5%).
  crane: {
    cells: 2,
    hull: [98, 1655],
    deck: 607,
    walk: 1165,
    rise: 2.44,
    outline: [
      'M215 130 L1540 130 C1625 133 1655 190 1655 270 L1655 1140 C1655 1210 1620 1243 1550 1243 L205 1243 C135 1243 98 1210 98 1140 L98 270 C98 190 135 133 215 130 Z',
    ],
    windows: [[433, 404, 44], [1295, 404, 44], [166, 478, 18, 88], [1588, 478, 18, 88]],
    fills: [{ to: [258, 658, 56, 275], from: [324, 658, 56, 275] }],
    points: { lampL: [240, 412], lampR: [1520, 412], portL: [433, 404], portR: [1295, 404], archL: [166, 478], archR: [1588, 478], deckTop: [880, 607] },
  },
  // The Signal array (A5-03n): Signal-L-2, the deck at 596 / floor 1010. The upper story is within 5%. The lower story is 25% short, so the six rows of shadow under the deck (630-636) are repeated to make up the gap.
  signal: {
    cells: 2,
    hull: [97, 1648],
    marks: [[133, 0], [596, 200], [628, 214], [630, 215.5], [636, 269], [1010, 440], [1112, 480]],
    walk: 1010,
    rise: 2.43,
    outline: [
      'M215 133 L1530 133 C1612 136 1647 190 1648 270 L1648 985 C1648 1060 1620 1110 1545 1112 L205 1112 C130 1110 98 1062 97 985 L97 270 C98 190 135 136 215 133 Z',
    ],
    windows: [[428, 407, 33], [1287, 405, 33], [152, 500, 11, 92], [1586, 500, 11, 92]],
    points: { lampL: [240, 410], lampR: [1510, 410], portL: [428, 407], portR: [1287, 405], ring: [878, 858], deckTop: [880, 596] },
  },  // The Crew quarters (A5-03o): Crew-W-1. The hull steps in above the deck (upper 180-1866, lower 128-1918), so each story gets its own columns, blended over the deck's face. The upper story is a hair squeezed (1.79 px a unit across, 1.97 down, +10%), so its outer plating is widened a little. The lower story is short, so six rows of plain wall under the deck (598-604) are repeated.
  bedroom: {
    cells: 3,
    hull: [128, 1918],
    xmarks: [[128, 0], [130, 1], [1916, 959], [1918, 960]],
    xrows: [
      [556, [[180, 0], [184, 12], [1862, 948], [1866, 960]]],
      [566, [[162.8, 0], [166.2, 8.4], [1879.8, 951.6], [1883.2, 960]]],
      [576, [[145.7, 0], [148.4, 4.7], [1897.6, 955.3], [1900.3, 960]]],
      [1e5, [[128, 0], [130, 1], [1916, 959], [1918, 960]]],
    ],
    marks: [[157, 0], [551, 200], [580, 214.7], [598, 225.3], [604, 259.5], [910, 440], [988, 480]],
    walk: 910,
    rise: 1.8,
    outline: [
      'M330 157 L1745 157 C1815 160 1866 215 1866 290 L1866 540 C1866 560 1880 566 1895 568 C1912 572 1918 585 1918 610 L1918 890 C1918 950 1880 988 1815 988 L240 988 C170 988 128 950 128 890 L128 610 C128 585 134 572 152 568 C168 565 182 560 182 540 L182 290 C182 215 235 160 330 157 Z',
    ],
    windows: [[249, 425, 17, 98], [453, 733, 37]],
    points: { lantern: [402, 345], lampBed: [472, 418], lampChair: [1455, 430], lampDesk: [1262, 740], archPort: [252, 425], port: [453, 733], deckTop: [1000, 551], bed: [580, 500] },
  },  // The Riser shaft (A5-03k): three stories on the 1x3 room's floors (200 / 440 / 680). The rows 358-433 of the top story are plain wall and come out; the rest squeezes within about 12%.
  shaft: {
    cells: 1,
    hull: [82, 686],
    marks: [[88, 0], [358, 128], [433, 128], [585, 200], [1052, 440], [1505, 680]],
    walk: 1505,
    rise: 2.11,
    outline: [
      'M148 91 L620 91 C664 91 683 125 683 170 L683 1510 C683 1552 656 1585 614 1585 L154 1585 C112 1585 85 1552 85 1510 L85 170 C85 125 104 91 148 91 Z',
    ],
    windows: [[380, 183, 30, 10], [207, 340, 17], [197, 851, 17], [562, 862, 17]],
    points: { lampA: [215, 247], lampB: [545, 247], lampC: [150, 785], lampD: [608, 775], lampE: [551, 1150], portA: [207, 340], portB: [197, 851], portC: [562, 862], ceilHatchBottom: [380, 205], floorHatchTop: [380, 1478] },
  },
  // The Sanctuary tank room (A5-03p2): Sanct-R-4 (2176x1088), painted to the live tank (room x 67..717, y 54..418). The opening is measured at x 154..1675, y 131..939 and cleared as one hole for the live water; the columns are fit to the tank (window 5% narrow of the rows' scale) and the plain wall bay on the right is stretched 9%.
  gtank: {
    cells: 3,
    density: 2, // the master is 2.3 px a unit; 3 would only upsample it
    hull: [18, 2150],
    xmarks: [[18, 4], [154, 67], [1675, 717], [2150, 950]],
    marks: [[131, 54], [939, 418]],
    walk: 988,
    rise: 2.22,
    outline: [
      'M340 39 L1828 39 C1966 39 2074 82 2120 182 C2141 232 2147 300 2147 400 L2147 1020 Q2147 1050 2120 1052 L66 1052 Q24 1050 21 1020 L21 400 C21 300 27 232 48 182 C94 82 202 39 340 39 Z',
    ],
    holes: [rrect(155, 132, 1674, 938, [165, 66, 62, 125])],
    points: { lamp: [1835, 320], port: [2038, 532], deckTop: [1000, 957] },
  },
  // The up/down corridor (A5-03i): the junction's frame, with oval windows and no side doors.
  vcorridor: {
    cells: 1,
    hull: [86, 1447],
    walk: 740,
    rise: 3.9,
    outline: [
      'M200 120 L1330 120 C1410 123 1446 175 1447 250 L1447 700 C1446 780 1410 833 1335 835 L215 835 C140 833 87 780 86 700 L86 250 C87 175 125 123 200 120 Z',
      'M86 372 Q62 375 49 398 Q42 430 44 462 Q47 500 61 518 Q72 530 86 532 Z',
      'M1447 372 Q1470 374 1482 398 Q1488 430 1486 462 Q1482 500 1468 518 Q1458 530 1447 532 Z',
    ],
    windows: [[470, 283, 27], [1055, 284, 30], [161, 428, 23, 63], [1359, 425, 22, 58]],
    points: { lampA: [290, 262], lampB: [400, 280], lampC: [1222, 262], lampD: [1108, 262], windowLeft: [470, 283], windowRight: [1058, 283], ovalLeft: [161, 428], ovalRight: [1359, 425], ceilHatchBottom: [770, 236], floorHatchTop: [770, 718] },
  },
  // The two power rooms (A5-03i), on the feeder's frame: the same hull, deck and floor rows.
  turbine: {
    cells: 1,
    hull: [108, 922],
    deck: 690,
    walk: 1290,
    rise: 2.8,
    outline: [
      'M205 137 L828 137 C885 140 921 190 922 255 L922 1290 C921 1342 885 1371 830 1372 L200 1372 C145 1371 109 1342 108 1290 L108 255 C109 190 145 140 205 137 Z',
    ],
    // The porthole's sea is punched clear (the live sea shows) and the propeller is kept as a part that turns.
    windows: [[524, 484, 181, 179], [156, 522, 17, 156]],
    rotors: { rotor: [524, 497, 152] },
    points: { lamp: [215, 395], windowArch: [154, 424], hub: [524, 497], hubEdge: [676, 497], gauge: [598, 1020] },
  },
  thermal: {
    cells: 1,
    hull: [108, 922],
    deck: 688,
    walk: 1290,
    rise: 2.8,
    outline: [
      'M205 137 L828 137 C885 140 921 190 922 255 L922 1290 C921 1342 885 1371 830 1372 L200 1372 C145 1371 109 1342 108 1290 L108 255 C109 190 145 140 205 137 Z',
    ],
    windows: [[156, 530, 17, 165]],
    points: { lamp: [215, 395], windowArch: [154, 424], core: [508, 520], coreEdge: [583, 520] },
  },
  revive: {
    cells: 2,
    hull: [83, 1705],
    walk: 582,
    rise: 2.72,
    outline: [
      'M205 64 L1588 64 C1660 67 1702 124 1702 205 L1702 550 C1702 606 1668 634 1614 634'
      + ' L173 634 C119 634 86 606 86 550 L86 205 C88 124 130 67 205 64 Z',
      'M84 285 Q62 288 57 320 Q53 360 57 400 Q63 428 84 430 Z',
      'M1704 283 Q1724 286 1729 320 Q1733 360 1729 400 Q1724 428 1704 430 Z',
    ],
    windows: [[375, 218, 28], [1481, 218, 28]],
    /** The painted glow on the water, taken down so the live rings and motes read: [x, y, rx, ry]. */
    soften: [900, 368, 370, 72],
    points: { leftLamp: [620, 190], midLamp: [902, 190], rightLamp: [1137, 190], windowLeft: [375, 218], windowRight: [1481, 218], water: [897, 374] },
  },
};

/** Output pixels per room unit (phones take two thirds of this: src/interior/roomArt.ts). */
const DENSITY = 3;
const CELL_W = 320;
const FLOOR_Y = 200;

const [name, source, review] = process.argv.slice(2);
const spec = ROOMS[name];
if (!spec || !source) throw new Error(`usage: node scripts/prep-painted-room.mjs <${Object.keys(ROOMS).join('|')}> <master.png> [review.png]`);

/** Runs in the page. */
async function cut(spec, url, DENSITY, CELL_W, FLOOR_Y) {
  const img = new Image();
  img.src = url;
  await img.decode();
  // `xmarks` [[master x, room x], ...] fit a wide room in vertical slices, as `marks` does in rows.
  const xm = spec.xmarks ?? [[spec.hull[0], 0], [spec.hull[1], CELL_W * spec.cells]];
  const xb = [];
  for (let i = 0; i < xm.length - 1; i++) {
    const [p0, u0] = xm[i], [p1, u1] = xm[i + 1];
    xb.push({ x0: i === 0 ? -1e5 : p0, x1: i === xm.length - 2 ? 1e5 : p1, p0, u0, kx: (u1 - u0) / (p1 - p0) });
  }
  const kx = xb[0].kx;
  // `xrows` [[last master row, xmarks], ...]: a different column fit for each stretch of rows (a hull that steps in above the deck).
  const mkXb = (xm2) => {
    const out = [];
    for (let i = 0; i < xm2.length - 1; i++) {
      const [p0, u0] = xm2[i], [p1, u1] = xm2[i + 1];
      out.push({ x0: i === 0 ? -1e5 : p0, x1: i === xm2.length - 2 ? 1e5 : p1, p0, u0, kx: (u1 - u0) / (p1 - p0) });
    }
    return out;
  };
  const ky = 1 / spec.rise;
  const ux = (px) => { const b = xb.find((q) => px <= q.x1) ?? xb[xb.length - 1]; return b.u0 + (px - b.p0) * b.kx; };
  // One scale, or (a two-deck room) one above the upper deck's floor and another below it.
  const low = spec.deck === undefined ? ky : 240 / (spec.walk - spec.deck);
  let bands = spec.deck === undefined ? [{ y0: -1e5, y1: 1e5, ky, at: spec.walk }]
    : [{ y0: -1e5, y1: spec.deck, ky, at: spec.deck }, { y0: spec.deck, y1: 1e5, ky: low, at: spec.deck }];
  // `marks` [[master row, room y], ...]: a piecewise fit for a room of three stories or a cut. Two marks at one room y remove the rows between them.
  if (spec.marks) {
    const m = spec.marks;
    bands = [];
    for (let i = 0; i < m.length - 1; i++) {
      const [p0, u0] = m[i], [p1, u1] = m[i + 1];
      bands.push({ y0: i === 0 ? -1e5 : p0, y1: i === m.length - 2 ? 1e5 : p1, ky: (u1 - u0) / (p1 - p0), p0, u0 });
    }
  }
  if (spec.xrows) {
    // Split the row bands at each limit, and give each piece its own columns.
    const lims = spec.xrows.map(([lim]) => lim);
    const split = [];
    for (const b of bands) {
      let lo = b.y0;
      for (const lim of lims) if (lim > lo && lim < b.y1) { split.push({ ...b, y0: lo, y1: lim }); lo = lim; }
      split.push({ ...b, y0: lo });
    }
    bands = split;
    for (const b of bands) {
      const mid = Math.min(Math.max((b.y0 + b.y1) / 2, -1e4), 1e4);
      b.xb = mkXb(spec.xrows.find(([lim]) => mid <= lim)[1]);
    }
  }
  const uyb = (b, py) => (b.u0 !== undefined ? b.u0 + (py - b.p0) * b.ky : FLOOR_Y + (py - b.at) * b.ky);
  const uy = (py) => uyb(bands.find((b) => py <= b.y1) ?? bands[bands.length - 1], py);
  // The outline's own numbers give the crop.
  const nums = spec.outline.join(' ').match(/-?\d+(\.\d+)?/g).map(Number);
  const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
  const left = Math.floor(ux(Math.min(...xs))), top = Math.floor(uy(Math.min(...ys)));
  const width = Math.ceil(ux(Math.max(...xs))) - left, height = Math.ceil(uy(Math.max(...ys))) - top;
  // Parts go in a strip under the painting: the game draws them as live pieces of the same texture.
  const parts = {};
  let atlasX = 0, strip = 0;
  for (const [name, poly] of Object.entries(spec.parts ?? {})) {
    const px = poly.map((p) => p[0]), py = poly.map((p) => p[1]);
    const x = ux(Math.min(...px)), y = uy(Math.min(...py));
    const w = Math.ceil(ux(Math.max(...px)) - x), h = Math.ceil(uy(Math.max(...py)) - y);
    parts[name] = { x: Math.round(x), y: Math.round(y), w, h, ax: atlasX, ay: height + 4, poly, mx: Math.min(...px), my: Math.min(...py) };
    atlasX += w + 4;
    strip = Math.max(strip, h + 4);
  }
  // Turning pieces: a round piece of the painting with its water keyed out, kept in the strip to be rotated about its middle.
  for (const [name, [cx, cy, r]] of Object.entries(spec.rotors ?? {})) {
    const w = Math.ceil(2 * r * kx);
    parts[name] = { x: Math.round(ux(cx) - w / 2), y: Math.round(uy(cy) - w / 2), w, h: w, ax: atlasX, ay: height + 4, rotor: [cx, cy, r] };
    atlasX += w + 4;
    strip = Math.max(strip, w + 4);
  }
  const c = Object.assign(document.createElement('canvas'), { width: width * DENSITY, height: (height + strip) * DENSITY });
  const g = c.getContext('2d');
  const master = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
  const mg = master.getContext('2d');
  mg.drawImage(img, 0, 0);
  for (const { to, from, feather = 0 } of spec.fills ?? []) {
    const [x, y, w, h] = to;
    const patch = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const pg = patch.getContext('2d');
    pg.drawImage(img, ...from, 0, 0, w, h);
    if (feather) {
      // Fade the top edge into the wall around it.
      pg.globalCompositeOperation = 'destination-in';
      const fade = pg.createLinearGradient(0, 0, 0, feather);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, '#000');
      pg.fillStyle = fade;
      pg.fillRect(0, 0, w, h);
    }
    mg.drawImage(patch, x, y);
  }
  if (spec.soften) {
    const [x, y, rx, ry] = spec.soften;
    mg.save();
    mg.translate(x, y);
    mg.scale(1, ry / rx);
    mg.globalCompositeOperation = 'multiply';
    const dim = mg.createRadialGradient(0, 0, rx * 0.45, 0, 0, rx);
    dim.addColorStop(0, 'rgba(128,160,150,0.85)');
    dim.addColorStop(1, 'rgba(128,160,150,0)');
    mg.fillStyle = dim;
    mg.beginPath();
    mg.arc(0, 0, rx, 0, Math.PI * 2);
    mg.fill();
    mg.restore();
  }
  g.imageSmoothingQuality = 'high';
  const path = new Path2D(spec.outline.join(' '));
  const pattern = g.createPattern(master, 'no-repeat');
  for (const band of bands) {
  if (band.ky === 0) continue; // a removed band
  for (const xs of band.xb ?? xb) {
  g.save();
  g.setTransform(xs.kx * DENSITY, 0, 0, band.ky * DENSITY, (xs.u0 - xs.p0 * xs.kx - left) * DENSITY, (uyb(band, 0) - top) * DENSITY);
  g.beginPath();
  g.rect(xs.x0, band.y0, xs.x1 - xs.x0, band.y1 - band.y0);
  g.clip();
  g.fillStyle = pattern;
  g.fill(path); // filled, not clipped, so the edge is anti-aliased
  g.globalCompositeOperation = 'destination-out';
  // `holes`: polygons (master px) cleared for live water, such as a moon pool.
  for (const h of spec.holes ?? []) {
    g.fillStyle = '#000';
    g.fill(new Path2D(`M${h.map((q) => q.join(' ')).join(' L')} Z`));
  }
  for (const [x, y, r, ry = r] of spec.windows ?? []) {
    // (An oval one is a circle squashed: the same soft edge all round.)
    g.save();
    g.translate(x, y);
    g.scale(1, ry / r);
    const soft = g.createRadialGradient(0, 0, r - 3, 0, 0, r);
    soft.addColorStop(0, '#000');
    soft.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = soft;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.restore();
  }
  }
  g.globalCompositeOperation = 'source-over';
  for (const p of Object.values(parts)) {
    if (p.rotor) {
      const [cx, cy, r] = p.rotor;
      const t = Object.assign(document.createElement('canvas'), { width: p.w * DENSITY, height: p.h * DENSITY });
      const tg = t.getContext('2d');
      tg.imageSmoothingQuality = 'high';
      tg.drawImage(master, cx - r, cy - r, 2 * r, 2 * r, 0, 0, t.width, t.height);
      const px = tg.getImageData(0, 0, t.width, t.height);
      for (let i = 0; i < px.data.length; i += 4) {
        // Water is cyan (blue well above red); the blades are brass and grey.
        const water = px.data[i + 2] - px.data[i];
        const x = ((i / 4) % t.width) - t.width / 2, y = Math.floor(i / 4 / t.width) - t.height / 2;
        const edge = Math.min(1, Math.max(0, (t.width / 2 - Math.hypot(x, y)) / 4));
        px.data[i + 3] = Math.round(255 * edge * (1 - Math.min(1, Math.max(0, (water - 38) / 26))));
      }
      tg.putImageData(px, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(t, p.ax * DENSITY, p.ay * DENSITY);
      p.mx = cx; p.my = cy;
      continue;
    }
    g.setTransform(kx * DENSITY, 0, 0, ky * DENSITY, (p.ax - ux(p.mx) + ux(0)) * DENSITY, (p.ay - uy(p.my) + uy(0)) * DENSITY);
    g.fillStyle = g.createPattern(img, 'no-repeat');
    g.fill(new Path2D(`M${p.poly.map((q) => q.join(' ')).join(' L')} Z`));
    delete p.poly; delete p.mx; delete p.my; delete p.rotor;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const points = Object.fromEntries(Object.entries(spec.points).map(([k, [x, y]]) => [k, [Math.round(ux(x)), Math.round(uy(y))]]));
  // The cleared holes, in room units, so the game can give each its own live water.
  (spec.holes ?? []).forEach((h, i) => { points[`hole${i}`] = h.map(([x, y]) => [Math.round(ux(x)), Math.round(uy(y))]); });
  // Review sheet: on magenta, which shows any stray painted sea or a hole that shouldn't be there.
  const s = Object.assign(document.createElement('canvas'), { width: c.width + 40, height: c.height + 40 });
  const sg = s.getContext('2d');
  sg.fillStyle = '#a0207a';
  sg.fillRect(0, 0, s.width, s.height);
  sg.drawImage(c, 20, 20);
  return { webp: c.toDataURL('image/webp', 0.9), sheet: s.toDataURL('image/png'), size: [c.width, c.height], meta: { left, top, width, height }, points, parts };
}

// A throwaway headless Chrome for its canvas.
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9347;
const profile = mkdtempSync(join(tmpdir(), 'paint-'));
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const url = `data:image/png;base64,${readFileSync(source).toString('base64')}`;
  const expression = `(${cut})(${[spec, url, spec.density ?? DENSITY, CELL_W, FLOOR_Y].map((v) => JSON.stringify(v)).join(',')})`;
  const reply = await new Promise((res) => {
    ws.onmessage = (m) => res(JSON.parse(m.data));
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  const out = reply.result?.result?.value;
  if (!out) throw new Error(JSON.stringify(reply.result?.exceptionDetails ?? reply));
  const dest = fileURLToPath(new URL('../src/art/rooms/', import.meta.url));
  mkdirSync(dest, { recursive: true });
  const bytes = Buffer.from(out.webp.split(',')[1], 'base64');
  writeFileSync(join(dest, `${name}.webp`), bytes);
  if (review) writeFileSync(review, Buffer.from(out.sheet.split(',')[1], 'base64'));
  console.log(`${name}.webp ${out.size.join('x')}, ${bytes.length} bytes`);
  console.log(`  ${name}: ${JSON.stringify(out.meta)}`);
  console.log(`  points ${JSON.stringify(out.points)}`);
  if (Object.keys(out.parts).length) console.log(`  parts ${JSON.stringify(out.parts)}`);
  ws.close();
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 500));
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
