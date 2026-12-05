# Web-Based Generative AI Tactical NPC Simulator — MVP Plan

> [!NOTE]
> **Project Codename**: Tactical-Mind Sandbox (Tentative)  
> **Document Version**: v1.2 (MVP Spec Finalized — Pure Frontend)  
> **Core Objective**: Build a lightweight, visual web-based tactical sandbox that demonstrates how a single Generative AI Commander (Google Gemini) understands custom grid terrain, organizes single or multiple NPCs in real time to execute modern squad-level coordinated tactics, and transparently presents the AI's reasoning and decision-making process in a right-hand panel.

### Locked Design Decisions
- **Command Architecture**: Adopts a **Single LLM Commander** to oversee the entire squad, ensuring cohesive squad coordination while reducing API latency and cost.
- **Enemy Control & Extensibility**: In the MVP phase, enemies use a **rule-based FSM (Patrol / Alert / Seek Cover & Return Fire)**, but a unified `FactionController` interface is abstracted underneath. In the future, the enemy controller can be swapped with another Gemini instance to seamlessly enable **AI vs. AI** matches.
- **AI Model Engine**: Powered primarily by the **Google Gemini API (`@google/genai`)** (`gemini-2.5-flash` prioritized for Real-Time mode; `gemini-2.5-flash` / `gemini-2.5-pro` supported for Turn-Based mode).
- **Editable Tactical Prompt**: A **simple System Prompt text editor** is built into the right-hand panel, preloaded with a "Modern Squad Tactics Default Prompt." Users can tweak the text or reset to default at any time to observe how different doctrines affect AI decisions.
- **Pure Frontend Deployment (BYOK + Offline Mock)**: Runs 100% client-side in the browser with no backend server required. Users enter their Gemini API Key in the UI (stored locally in `localStorage`, with optional `VITE_GEMINI_API_KEY` support for local development), paired with a built-in Offline Mock / Replay mode for zero-friction demos.

---

## 1. Project Overview & Core Vision

Traditional game NPCs rely heavily on Finite State Machines (FSM) or Behavior Trees. While stable, they lack "tactical creativity" and "explainability" when facing unfamiliar terrain or sudden combat developments.

This project aims to validate the capability of Generative AI as a "Tactical Commander (AI Commander)" through an **interactive web sandbox**:
- **Low Art Overhead, High Information Density**: Uses a wargame-style grid, simple geometric symbols, and tokens to present the full battlefield, focusing on "tactical logic" rather than complex 3D art.
- **Terrain as a Variable**: Users can freely place tiles (walls, cover, objectives, etc.) to alter the battlefield structure in real time and observe how the AI adapts its tactics (e.g., flanking, advancing via cover, crossfire).
- **White-Box AI Decisions**: A dedicated "AI Reasoning & Decision Panel" on the right side of the screen reveals the AI's situational assessment, Chain-of-Thought, and orders assigned to each NPC.
- **Dual-Mode Experience**: Offers both **Turn-Based** mode for deep step-by-step deduction and **Real-Time** mode for dynamic battlefield adaptation.

---

## 2. MVP Scope

To ensure the project can rapidly deliver an interactive, demonstrable product, we strictly separate MVP requirements from post-MVP extensions:

| Category | MVP Core Scope (In-Scope) | Future Extensions (Out-of-Scope / Post-MVP) |
| :--- | :--- | :--- |
| **Map & Editing** | Fixed-size 2D grid (e.g., `16×12`); placeable walls, half-cover, objectives, friendly/enemy tokens; 3 built-in preset maps | Infinite scrolling maps, multi-story elevation, destructible terrain, cloud map saving/sharing |
| **NPCs & Tactics** | 1–4 friendly NPCs (supports solo or squad coordination), 3 basic classes (Assault / Sniper / Heavy); simple enemy AI (Patrol / Alert / Return Fire) | Complex skill trees, morale/fatigue systems, vehicles, large-scale 100-unit armies |
| **AI Reasoning Display** | Right-hand panel displays real-time situation assessment, tactical intent, unit orders, and reasons; supports natural language high-level tactical goals | Real-time voice narration, multi-LLM battle leaderboards, automated battle replay video export |
| **Combat Modes** | Seamless switching between **Turn-Based** (synchronous deduction) and **Real-Time** (asynchronous dual-loop architecture) | Online multiplayer PvP, full physics collisions, realistic ballistics |
| **Visuals** | 2D grid + high-contrast geometric symbols/tokens + tactical intent overlays (path lines, vision cones, firing lines) | 3D models, skeletal animations, detailed textures, lighting & particle effects |

---

## 3. Core Functional Specifications

### 3.1 Interactive Grid Battlefield & Custom Map Editor
- **Grid System**: Default `16 × 12` (adjustable up to `20 × 15`) tiles, each with clear coordinate labels (e.g., `A1`–`P12` or `(x, y)`) so users can easily cross-reference coordinates mentioned by the AI on the right.
- **Tiles & Terrain Elements**:
  - `Wall / Solid Block (#)`: Blocks movement and Line of Sight (LoS); cannot be shot through.
  - `Half-Cover (=)`: Blocks movement but not LoS; units adjacent to cover gain defensive damage reduction (e.g., 50% hit chance reduction or damage mitigation).
  - `Difficult Terrain (~)`: Passable, but doubles movement cost / halves movement speed, adding tactical routing considerations.
  - `Objective (★)`: Capture or extraction point, providing the AI with a clear strategic goal.
- **Editing Experience**: Supports left-click/drag "brush painting," right-click quick erase, switching between "Edit Mode / Simulation Mode," plus "Clear All" and "Load Preset Battlefield (e.g., Crossroad Ambush, Stronghold Assault, Corridor Breach)."

### 3.2 Symbol & Token Visual Design Spec
Uses a highly recognizable abstract symbol system so battlefield states are clear at a glance:

| Element Type | Visual Symbol & Token Design | Additional Info Displayed |
| :--- | :--- | :--- |
| **Friendly Assault** | Cyan circle token + inner arrow/ID `A1` | Mini health bar above, facing angle indicator, current state tag (e.g., `FLANK`) |
| **Friendly Sniper** | Cyan triangle token + crosshair symbol `S1` | Long-range indicator, vision cone (shown on hover) |
| **Friendly Heavy** | Cyan hexagon/shield token `H1` | High health bar, suppression fire sector indicator |
| **Enemy Unit** | Orange-red diamond token `E1`, `E2` | Health bar, alert state symbol (`?` Suspicious / `!` Engaged) |
| **Tactical Intent Overlay** | Dashed arrows (movement paths), solid flash lines (firing trajectories), dashed target boxes (focus fire/suppression targets) | Linked with right-hand AI decision cards: hovering a card highlights the corresponding NPC and its planned route |

### 3.3 Generative AI Tactical Organization System (Single Commander)
- **Single LLM Commander**: One Gemini instance holds the full friendly vision and terrain data, formulating unified squad tactics and simultaneously assigning concrete actions to 1–4 NPCs (solo stealth or squad coordination), avoiding multi-agent communication latency and conflicting decisions.
- **Commander Orders & Simple Prompt Editor (Tactical Prompting & Editor)**:
  - **Live Tactical Command Bar**: Users can enter natural language mission goals at any time (e.g., "*H1 suppress from the front, A1 flank E1 along the left wall*") or click one-click preset templates (`Frontal Assault`, `Pincer Flank`, `Bounding Overwatch`, `Hold the Line`).
  - **Simple System Prompt Text Editor**: The right-hand panel includes a collapsible `Tactical Doctrine Editor (System Prompt Editor)` preloaded with the "Modern Squad Tactical Doctrine." Users can edit the text directly to change the AI's personality, rules of engagement, or theme, with "Apply" and "Reset to Default" buttons.
- **Spatial Encoding**:
  - To prevent LLM coordinate hallucinations, the system encodes the grid into an **ASCII Tactical Map + Structured JSON Situation Summary** (including pre-calculated "unit-to-unit Line of Sight (LoS)," "nearest cover coordinates," and "distances between friendlies and enemies").

### 3.4 Right-Hand AI Reasoning & Decision Panel (AI Brain Panel)
Fixed on the right side of the screen (occupying ~32%–36% width), containing five core sections:
1. **Command Bar**: Enter natural language orders, select tactical styles, or switch Gemini models.
2. **Collapsible Prompt Editor**: Expandable plain-text box where users can inspect and modify the Default Modern Tactical System Prompt, immediately affecting the next round of AI decisions.
3. **Live Chain-of-Thought**: Terminal/war-room style display of the AI's situational deduction (e.g., "*Enemy E1 is entrenched behind cover facing south; a frontal assault is too costly. Continuous half-cover along B4–B8 on the left is ideal for A1 to flank...*").
4. **Active Squad Orders**: Structured cards for each NPC displaying: `[Unit Token]`, `[Tactical Action]`, `[Target Tile/Enemy]`, and `[Brief Execution Reason]`.
5. **Decision Timeline**: Collapsible history of past turns/timestamps showing tactical pivots and how the AI adapts dynamically to casualties.

### 3.5 Dual Combat Modes: Turn-Based vs. Real-Time

| Comparison Dimension | Turn-Based Mode | Real-Time Mode |
| :--- | :--- | :--- |
| **Time Progression** | Discrete turns (Turn 1, Turn 2...), supporting "Step-by-Step" and "Auto-Continue Turns" | Continuous time (60 FPS rendering, 10 Hz logic tick), supporting Pause and `0.5x / 1x / 2x` speed |
| **AI Invocation Mechanism** | **Synchronous Wait**: Pauses each turn, waits for the LLM to complete deep tactical reasoning, then plays unit movement and firing animations | **Asynchronous Dual-Loop (Slow + Fast Loop)**: Battlefield runs smoothly without stuttering while waiting for API responses |
| **Decision Triggers** | Triggered once at the start of each turn | Periodic pulse (every 2.5–4 seconds) **OR** key event interrupts (new enemy spotted, ally heavily wounded, path blocked, stage objective reached) |
| **Showcase Advantage** | Ideal for deeply observing complex multi-step coordination and analyzing cause-and-effect per step | High immersion and spectacle; demonstrates the AI's ability to improvise in a dynamic battle |

---

## 4. System Architecture & Key Technical Design

### 4.1 Dual-Loop Decision Architecture (Solving Real-Time Latency)
LLM response times typically range from 1 to 3 seconds. Controlling every frame's movement directly via the LLM in Real-Time mode would freeze the screen. This MVP adopts a separated **"Strategic Brain (Slow Loop) + Reflex Cerebellum (Fast Loop)"** architecture:

```mermaid
flowchart LR
    User["User Actions - Place Tiles / Edit Prompt / Issue Orders"] --> State["Battlefield State Engine - Grid + Units + LoS"]

    subgraph FastLoop["Local Reflex Execution Layer Fast Loop (10Hz / 60FPS)"]
        State --> Executor["Local Micro-Execution - A* Pathfinding / Cover Check / Fire Cooldown"]
        Executor --> Renderer["2D Grid Canvas Renderer - Tokens + Tactical Intent Overlays"]
        State --> EnemyCtrl["Enemy FactionController (MVP: FSM / Future: Gemini)"]
        EnemyCtrl --> Executor
    end

    subgraph SlowLoop["Friendly FactionController - Single Gemini Commander (Slow Loop)"]
        State -->|"ASCII Map + JSON Status"| Encoder["Spatial State Encoder"]
        Encoder -->|"System Prompt + Structured Output"| LLM["Google Gemini API"]
        LLM -->|"Validate Legal Coords & Actions"| Validator["Anti-Hallucination Validator"]
        Validator -->|"Dispatch Squad High-Level Intent & Targets"| Executor
        LLM -->|"Live Reasoning & Order Cards"| Panel["Right-Hand AI Brain Panel"]
    end
```

### 4.1.1 Faction Controller Abstraction (Preserving AI vs. AI Extensibility)
To let the enemy run on a lightweight, stable FSM during the MVP phase while preserving architectural flexibility for future "AI vs. AI Dual-Commander" battles, all factions implement a unified `FactionController` interface:

```ts
export interface FactionController {
  faction: 'BLUE' | 'RED';
  mode: 'LLM_COMMANDER' | 'FSM';
  // Takes the faction's visible battlefield snapshot and asynchronously returns tactical orders and reasoning
  decideOrders(snapshot: FactionPerceptionSnapshot): Promise<CommanderDecision>;
}
```
- **MVP Default Setup**: `BLUE` (Friendly) mounts `GeminiCommanderController`; `RED` (Enemy) mounts `FsmTacticalController` (with basic logic for patrolling, seeking nearest cover on contact, focusing nearest threat, and retreating at low HP).
- **Future AI vs. AI Expansion**: Simply swap `RED`'s controller to a second `GeminiCommanderController` (with a different System Prompt, e.g., defensive doctrine) and add a "Blue / Red" tab in the right-hand panel—no core simulation engine refactoring required.

### 4.2 Tactical Action Primitives
The LLM does not need to output low-level pixel movements; instead, it outputs high-level tactical primitives executed precisely by the local layer using A* pathfinding and combat rules:
- `MOVE_TO(x, y)`: Move to the specified tile (automatically pathfinds around obstacles).
- `TAKE_COVER(x, y, face_dir)`: Occupy the specified cover tile and watch toward the threat direction.
- `ENGAGE(target_id)`: Fire accurately at the specified enemy (automatically adjusts to a firing position if out of range or obstructed).
- `SUPPRESS(target_id | area)`: Lay down suppressive fire on a target or area, reducing enemy accuracy and movement speed to cover allies.
- `FLANK(target_id, side)`: Plan a flanking route around the side to approach the target.
- `HOLD_AND_OVERWATCH(x, y)`: Hold position and enter Overwatch; automatically triggers a preemptive shot when an enemy enters LoS.

### 4.3 LLM Structured Output Format (JSON Schema Example)
Enforces the model's Structured Output (JSON Schema) to guarantee 100% reliable frontend parsing:

```json
{
  "situation_assessment": "Enemy E1 is holding mid-lane cover with a wide frontal firing arc; continuous walls on the left side block line of sight.",
  "tactical_intent": "Execute 'Frontal Suppression + Left Flank': H1 pins E1 from the front while A1 maneuvers around the left cover.",
  "orders": [
    {
      "unit_id": "H1",
      "action": "SUPPRESS",
      "target_unit": "E1",
      "target_pos": { "x": 6, "y": 7 },
      "reason": "Occupy mid-lane half-cover and suppress E1 to restrict its rotation."
    },
    {
      "unit_id": "A1",
      "action": "MOVE_TO",
      "target_unit": null,
      "target_pos": { "x": 3, "y": 4 },
      "reason": "Use the left wall blind spot to advance rapidly to the enemy's flank."
    }
  ],
  "replan_triggers": ["A1 reaches (3,4)", "H1 HP drops below 40%", "Unmarked enemy spotted"]
}
```

### 4.4 Default Modern Tactical System Prompt (Editable directly in UI)
Below is the default modern squad tactical doctrine built into the right-hand "Simple Prompt Editor," designed specifically for Google Gemini Structured Output and passed directly into `systemInstruction`:

```text
You are a Modern Tactical Squad Commander responsible for coordinating all friendly units (solo or squad) on a 2D grid battlefield to achieve mission objectives while minimizing casualties.

[Battlefield Symbols & Rules]
- `.` Open ground (passable, no cover)
- `#` Solid wall (blocks movement and Line of Sight [LoS], cannot be shot through)
- `=` Half-cover (blocks movement but not LoS; units adjacent to half-cover gain significant defensive damage reduction)
- `~` Difficult terrain (passable, but halves movement speed)
- `★` Mission objective (capture or breach target)

[Unit Roles]
- Assault: High mobility, strong close-to-mid-range firepower. Ideal for flanking, seizing key corners, and close-quarters breaching.
- Heavy: High health, excels at sustained suppressive fire (Suppress). Ideal for pinning enemies from frontal cover and covering allied movement.
- Sniper: Ultra-long range and high single-shot damage, but fragile in close combat. Ideal for occupying open-view distant cover for precision kills and Overwatch.

[Modern Squad Core Tactical Doctrine]
1. Fix and Flank: Against enemies entrenched in cover, never order a mindless full-squad frontal charge. Assign Heavy or firepower units to suppress from the front (SUPPRESS) to pin the enemy, while high-mobility units use wall blind spots and cover to flank from the side (FLANK / MOVE_TO).
2. Bounding Overwatch: Avoid exposing all units in open ground simultaneously during an advance. Keep at least one unit in cover on Overwatch (HOLD_AND_OVERWATCH) or providing covering fire while others bound forward to the next cover (TAKE_COVER).
3. Line of Sight & Cover Discipline: Prioritize ending movement adjacent to `=` half-cover or `#` wall corners. Only issue direct fire (ENGAGE) or suppression (SUPPRESS) orders against enemies explicitly marked as "visible" in the input data.
4. Solo Unit Adaptation: If only 1 friendly unit is on the field, avoid engaging multiple enemies head-on. Prioritize "Divide and Conquer"—use walls to break enemy crossfire LoS, then pick off isolated targets using cover advantages.
5. Dynamic Adaptation: Prioritize the Commander's (user's) latest tactical orders. If the planned route is blocked or a unit's HP is low (<35%), proactively adjust the route or order the wounded unit to fall back to cover, explaining why in your assessment.

[Output Requirements]
- Strictly follow the specified JSON Schema output; do not output any extra explanatory text.
- Write `situation_assessment` and `tactical_intent` in English, concisely and accurately (1–3 sentences each), clearly explaining how you leverage the current terrain and unit roles.
- Assign one legal, non-overlapping action order to every surviving friendly unit on the field; target coordinates must not land on `#` or `=`.
```

### 4.5 Anti-Hallucination & Fault Tolerance (Guardrails)
- **Legality Correction**: If the LLM specifies a `target_pos` on a wall or out of bounds, the Validator automatically snaps it to the "nearest legal walkable tile" and appends a minor adjustment note in the right-hand panel so the simulation never breaks.
- **API Latency & Timeout Fallback**: In Real-Time mode, if an API response exceeds a threshold (e.g., 5 seconds), NPCs continue executing their previous valid intent (or enter defensive Overwatch) and seamlessly switch once new orders arrive.
- **Offline Demo Mode (Mock / Replay Mode)**: Includes pre-recorded AI reasoning scripts so the UI can still be demonstrated smoothly without an API key or during unstable network conditions.

---

## 5. UI / UX Layout Plan

Adopts a three-column tactical command center layout so the user's eye flows naturally from "Left Editor/Controls → Center Battlefield → Right AI Reasoning":

```text
+---------------------------------------------------------------------------------------------------+
| [LOGO] Tactical-Mind  | Mode: [● Turn-Based | ○ Real-Time] | [▶ Run] [⏭ Step] [↺ Reset] | Map: [Alley ▼] |
+------------+----------------------------------------------------+---------------------------------+
| Map Tools  |               Center Tactical Grid                 |     Right: AI Brain Panel       |
| (Edit Mode)|                   (16 × 12 Grid)                   |                                 |
|            |    0  1  2  3  4  5  6  7  8  9 10 11 ...          | [Commander Tactical Input Box]  |
| [■] Wall   |  0 .  .  .  #  .  .  .  .  ★  .  .  .              |  "Suppress front, flank left"   |
| [═] Cover  |  1 .  .  .  #  .  .  ═  ═  ♦E1 .  .  .             |  [Presets: Flank|Assault|Hold]  |
| [~] Slow   |  2 .  .  .  #  .  .  .  .  .  .  #  .              | [⚙ Expand/Edit Tactical Prompt] |
| [★] Goal   |  3 .  .  .  .  .  .  .  .  .  .  #  .              |---------------------------------|
|            |  4 .  . (A1)---> Dashed Flank Path                 | 🧠 AI Live Reasoning            |
| [●] Assault|  5 .  .  ═  .  .  .  .  .  .  .  .  .              |  > Enemy E1 spotted in cover    |
| [▲] Sniper |  6 .  .  .  .  .  ═ [H1] ===> Suppression Line     |  > Mid-lane exposed, no charge  |
| [⬡] Heavy  |  7 .  .  .  .  .  .  .  .  .  .  .  .              |  > H1 suppress, A1 flank left   |
| [♦] Enemy  |                                                    |---------------------------------|
|            |                                                    | 📋 Active Squad Orders          |
| [⌫] Eraser |  Bottom Bar: Pos(6,6) | Turn 3 | Status: Thinking  |  [● A1] MOVE_TO (3,4)           |
| [🗑] Clear  |                                                    |   └ Reason: Use wall blind spot |
|            |                                                    |  [⬡ H1] SUPPRESS -> E1          |
|            |                                                    |   └ Reason: Pin enemy & cover A1|
+------------+----------------------------------------------------+---------------------------------+
```

---

## 6. Recommended Tech Stack

Guided by **rapid iteration and zero-install friction (play directly in the browser)**:

- **Frontend Framework**: React 19 + TypeScript + Vite (great DX, type safety, ideal for state machines and simulation engines).
- **Styling & UI Components**: Tailwind CSS + Lucide Icons (rapidly builds a crisp dark tactical radar / command center aesthetic).
- **Grid & Animation Rendering**: HTML5 Canvas 2D (or SVG + React; Canvas 2D is recommended for 60FPS smooth unit movement, path lines, vision masks, and firing effects in Real-Time mode).
- **Simulation Engine Architecture**: Pure TypeScript standalone module (`src/engine/`), containing:
  - `GridMap` (terrain and Bresenham Line of Sight [LoS])
  - `Pathfinder` (A* pathfinding algorithm)
  - `CombatSystem` (range, cover mitigation, hit/damage, and HP resolution)
  - `SimulationLoop` (unified abstraction driving both Turn-Based and Real-Time modes)
- **Generative AI Integration**:
  - Uses **Google Gemini API (`@google/genai`)**:
    - **Real-Time**: `gemini-2.5-flash` recommended (low latency, high throughput, supports JSON Schema output).
    - **Turn-Based**: Switchable between `gemini-2.5-flash` (with Thinking enabled) or `gemini-2.5-pro` (deep multi-step tactical deduction).
  - **Pure Frontend Architecture (Zero Backend)**: Calls the Gemini API directly from the browser via `@google/genai`, supporting Bring-Your-Own-Key (BYOK) via an in-app API Key setting (persisted in `localStorage`) plus optional `.env.local` (`VITE_GEMINI_API_KEY`) for local dev, and an Offline Mock Mode for instant testing/demos without an API key. Easily deployable to static hosting (GitHub Pages, Vercel, Firebase Hosting, etc.).

---

## 7. MVP Development Roadmap

Planned across four clear phases for a **2–3 week sprint (or 48-hour hackathon compressed version)**:

### Phase 1: Tactical Sandbox Foundation & Map Editor (Core Base)
- Set up the frontend project and three-column dark tactical UI layout.
- Implement grid data structures and Canvas 2D rendering (walls, half-cover, objectives, unit tokens).
- Complete the left-hand map editor (drag-painting, unit placement, eraser, 3 preset scenarios).

### Phase 2: Local Combat & Pathfinding Engine (Playable Without AI)
- Implement A* pathfinding, Bresenham Line of Sight (LoS), and cover logic.
- Implement basic combat rules (movement, firing, suppression, HP resolution, win/loss conditions) and simple enemy FSM.
- Complete switching between "Turn-Based" and "Real-Time" time drivers (initially tested with manual commands).

### Phase 3: Generative AI Commander & Right-Hand Brain Panel (Core Soul)
- Implement the "ASCII + JSON" dual spatial encoder and LLM Structured Output integration.
- Build the anti-hallucination Validator to translate AI output into local execution orders.
- Implement the right-hand AI Brain Panel (live reasoning display, squad order cards, history timeline, natural language command bar).
- Complete canvas "Tactical Intent Overlays" (dashed paths, suppression lines, card-to-token hover linking).

### Phase 4: Real-Time Async Tuning & Demo Polish (Highlight Refinement)
- Tune Slow Loop trigger frequency and event interrupts in Real-Time mode (avoiding excessive API calls while maintaining agile reactions).
- Optimize the System Prompt for classic tactical scenarios (flanking, pinning & enveloping, solo stealth).
- Add offline Mock / Replay mode and onboarding tooltips to ensure zero-failure live demos.

---

## 8. Risk Assessment & Mitigation Strategies

| Risk Item | Impact | Mitigation Strategy |
| :--- | :---: | :--- |
| **LLM Spatial Hallucination** (walking into walls, shooting through walls) | High | Pre-calculate "visible enemy list per unit" and "adjacent cover coordinates" in code before sending the prompt, and add a coordinate legality Validator on the output. |
| **Real-Time API Latency Causing NPCs to Freeze** | High | Strictly enforce the dual-loop architecture: the LLM only updates high-level Intent while the local engine autonomously pathfinds and fires, maintaining the previous valid tactic while waiting. |
| **Excessive Token Consumption (High-Frequency Real-Time Calls)** | Medium | Use "compact ASCII encoding" to compress prompt length; implement event-driven throttling (minimum 2.5–3s interval and only call when battlefield state changes meaningfully). |
| **AI Reasoning Text Too Long to Read in Real Time** | Medium | Enforce Schema to split output into a "brief situation summary (2–3 sentences)" and "structured unit action cards," supplemented by visual map overlays. |

---

## 9. MVP Acceptance Criteria & Classic Demo Scenarios

### Definition of Done
1. Users can draw a custom map with cover and corridors and place friendly/enemy NPCs within 30 seconds.
2. Both **Turn-Based** and **Real-Time** modes run combat stably until victory or defeat without stuttering or crashing.
3. The right-hand panel clearly presents the AI's reasoning and each NPC's decision rationale, matching the NPCs' actual actions on the left canvas.
4. When the user modifies terrain mid-battle (e.g., blocking the original attack route) or enters a new natural language tactical order, the AI clearly perceives the change and proposes a new counter-strategy.

### Recommended Demo Scenarios
- **Scenario A — Dynamic Terrain Adaptation (Turn-Based)**: Place cover and heavy defenders in the center of a narrow corridor. Mid-battle, the user suddenly "opens a breach" in the left wall, demonstrating the right-hand AI reasoning immediately detecting the new route and ordering the Assault unit to flank through it.
- **Scenario B — Squad Coordinated Flank (Real-Time)**: 1 Heavy + 2 Assault units vs. stronghold defenders, demonstrating how the AI coordinates "suppressive fire" and "double-wing flanking" in real time while tactical analysis scrolls live on the right.
