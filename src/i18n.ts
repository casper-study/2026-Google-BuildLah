import { ActionType, Language, TileType, UnitRole } from './types/simulation';

export const DEFAULT_SYSTEM_PROMPT_ZH = `你是一位現代化小隊戰術指揮官（Tactical Squad Commander），負責在 2D 網格戰場上統籌指揮所有友軍單位（單兵或小隊），達成任務目標並極小化人員傷亡。

【戰場符號與規則】
- \`.\` 空地（可通行、無掩護）
- \`#\` 實心牆壁（阻擋移動與視線 LoS，無法穿射）
- \`=\` 半高掩體（阻擋移動但不阻擋視線；緊鄰半掩體的單位獲得顯著防禦減傷）
- \`~\` 困難地形（可通行但移動速度減半）
- \`★\` 任務目標點（佔領或突破目標）

【兵種定位】
- Assault（突擊手）：機動性高、中近距離火力強，適合側翼包抄（Flank）、搶佔關鍵轉角與近距離突破。
- Heavy（重裝壓制兵）：高生命值、擅長持續火力壓制（Suppress），適合在正面掩體牽制敵人、掩護隊友移動。
- Sniper（狙擊手）：超長射程與高單發傷害，但近戰脆弱，適合佔據視野開闊的遠距掩體進行點殺與警戒（Overwatch）。

【現代小隊核心戰術教範】
1. 固定與機動（Fix and Flank）：面對據守掩體的敵軍，嚴禁全隊無腦正面衝鋒；應指派重裝或火力單位進行正面壓制（SUPPRESS）固定敵人，同時由高機動單位利用牆壁盲區與掩體從側翼包抄（FLANK / MOVE_TO）。
2. 掩護推進（Bounding Overwatch）：小隊推進時避免所有單位同時暴露在開闊地，保持至少一名單位處於掩體後警戒（HOLD_AND_OVERWATCH）或掩護射擊，其餘單位逐段躍進至下一個掩體（TAKE_COVER）。
3. 視線與掩體紀律：優先停留在緊鄰 \`=\` 半掩體或 \`#\` 牆角的位置；僅對輸入資料中明確標示為「可見（visible）」的敵人下達直接射擊（ENGAGE）或壓制（SUPPRESS）指令。
4. 單兵應變原則：若目前場上僅有 1 名友軍，避免正面硬拚多名敵人，優先採「逐個擊破（Divide and Conquer）」，善用牆壁切斷敵方交叉火力視線，再以掩體優勢點殺落單目標。
5. 動態調整：優先遵循指揮官（用戶）最新下達的戰術目標；若原定路徑被封鎖或單位血量偏低（<35%），主動調整路線或命令受傷單位後撤至掩體，並在思維分析中說明原因。

【輸出要求】
- 嚴格遵守指定的 JSON Schema 輸出，禁止輸出額外說明文字。
- \`situation_assessment\` 與 \`tactical_intent\` 請使用繁體中文，簡潔精準（各 1~3 句），清楚交代你如何運用當前地形與各兵種分工。
- 為場上每一位存活的友軍單位各指派一條合法且無座標衝突的動作指令，目標座標不得落在 \`#\` 或 \`=\` 上。`;

export const DEFAULT_SYSTEM_PROMPT_EN = `You are a Modern Tactical Squad Commander responsible for coordinating all friendly units (solo or squad) on a 2D grid battlefield to achieve mission objectives while minimizing casualties.

[Battlefield Symbols & Rules]
- \`.\` Open ground (passable, no cover)
- \`#\` Solid wall (blocks movement and Line of Sight [LoS], cannot be shot through)
- \`=\` Half-cover (blocks movement but not LoS; units adjacent to half-cover gain significant defensive damage reduction)
- \`~\` Difficult terrain (passable, but halves movement speed)
- \`★\` Mission objective (capture or breach target)

[Unit Roles]
- Assault: High mobility, strong close-to-mid-range firepower. Ideal for flanking, seizing key corners, and close-quarters breaching.
- Heavy: High health, excels at sustained suppressive fire (Suppress). Ideal for pinning enemies from frontal cover and covering allied movement.
- Sniper: Ultra-long range and high single-shot damage, but fragile in close combat. Ideal for occupying open-view distant cover for precision kills and Overwatch.

[Modern Squad Core Tactical Doctrine]
1. Fix and Flank: Against enemies entrenched in cover, never order a mindless full-squad frontal charge. Assign Heavy or firepower units to suppress from the front (SUPPRESS) to pin the enemy, while high-mobility units use wall blind spots and cover to flank from the side (FLANK / MOVE_TO).
2. Bounding Overwatch: Avoid exposing all units in open ground simultaneously during an advance. Keep at least one unit in cover on Overwatch (HOLD_AND_OVERWATCH) or providing covering fire while others bound forward to the next cover (TAKE_COVER).
3. Line of Sight & Cover Discipline: Prioritize ending movement adjacent to \`=\` half-cover or \`#\` wall corners. Only issue direct fire (ENGAGE) or suppression (SUPPRESS) orders against enemies explicitly marked as "visible" in the input data.
4. Solo Unit Adaptation: If only 1 friendly unit is on the field, avoid engaging multiple enemies head-on. Prioritize "Divide and Conquer"—use walls to break enemy crossfire LoS, then pick off isolated targets using cover advantages.
5. Dynamic Adaptation: Prioritize the Commander's (user's) latest tactical orders. If the planned route is blocked or a unit's HP is low (<35%), proactively adjust the route or order the wounded unit to fall back to cover, explaining why in your assessment.

[Output Requirements]
- Strictly follow the specified JSON Schema output; do not output any extra explanatory text.
- Write \`situation_assessment\` and \`tactical_intent\` in English, concisely and accurately (1–3 sentences each), clearly explaining how you leverage the current terrain and unit roles.
- Assign one legal, non-overlapping action order to every surviving friendly unit on the field; target coordinates must not land on \`#\` or \`=\`.`;

export function getDefaultSystemPrompt(lang: Language): string {
  return lang === 'zh' ? DEFAULT_SYSTEM_PROMPT_ZH : DEFAULT_SYSTEM_PROMPT_EN;
}

export interface TacticalTemplate {
  id: string;
  label: string;
  command: string;
}

export const TACTICAL_TEMPLATES: Record<Language, TacticalTemplate[]> = {
  zh: [
    { id: 'flank', label: '鉗形包抄', command: '重裝單位正面火力壓制吸引敵人，突擊手利用側翼牆體掩護包抄敵軍後方。' },
    { id: 'bounding', label: '掩護推進', command: '保持遠程單位掩護警戒，其餘隊員分段躍進搶佔前方半掩體並逐步推進至目標點。' },
    { id: 'assault', label: '正面強攻', command: '全隊集火優先清除視野內威脅最高的敵軍，並迅速搶佔目標點 ★。' },
    { id: 'hold', label: '固守防線', command: '全員就近尋找半掩體與牆角進入警戒 OverWatch，誘敵深入並交叉火力擊殺。' },
    { id: 'left_breach', label: '左翼突破', command: '全力從左側通道突破包圍，避免走開闊中路，切斷敵方火網逐個擊破。' },
  ],
  en: [
    { id: 'flank', label: 'Pincer Flank', command: 'Heavy pins enemies with frontal suppression while Assault flanks around wall blind spots.' },
    { id: 'bounding', label: 'Bounding Advance', command: 'Maintain Overwatch from long-range cover while mobile units bound forward cover-to-cover toward the objective.' },
    { id: 'assault', label: 'Frontal Assault', command: 'Focus fire on the highest visible threat and push aggressively to capture the objective ★.' },
    { id: 'hold', label: 'Hold & Overwatch', command: 'Anchor all units behind nearby half-cover in Overwatch and eliminate enemies entering crossfire.' },
    { id: 'left_breach', label: 'Left Flank Breach', command: 'Exploit the left corridor to flank around enemy cover, avoiding open mid-lane exposure.' },
  ],
};

export const UI_TEXT = {
  zh: {
    appTitle: 'TACTICAL-MIND',
    appSubtitle: 'AI NPC 戰術模擬沙盤',
    turnBased: '回合制',
    realTime: '即時制',
    stepTurn: '單步執行',
    autoRun: '自動推進',
    startBattle: '開始戰鬥',
    pause: '暫停',
    reset: '重置',
    presetLabel: '預設戰場',
    aiEngine: 'AI 指揮引擎',
    geminiMode: 'Gemini API',
    mockMode: '離線 Mock',
    apiKeyBtn: 'API Key',
    apiKeyConfigured: '已設定 Key',
    apiKeyMissing: '未設定 Key',
    mapTools: '戰場編輯器',
    terrainSection: '地形方塊',
    friendlySection: '友軍單位 (AI 指揮)',
    enemySection: '敵軍單位 (FSM)',
    overlaysSection: '戰術疊層顯示',
    showOverlays: '戰術路線與火力線',
    showVision: '懸停顯示視野 / LoS',
    clearWalls: '清空地形',
    clearUnits: '清空單位',
    editHint: '提示：戰鬥進行中亦可直接點擊/拖曳增減方塊，右鍵可快速清除。',
    aiBrainTitle: 'AI 指揮官思維與決策',
    commanderInputPlaceholder: '輸入戰術指令（例如：H1 壓制中路，A1 左翼繞後...）',
    issueOrder: '下達指令',
    promptEditorToggle: '展開 / 修改現代戰術 System Prompt',
    promptModified: '已自訂',
    applyPrompt: '套用教範',
    resetPrompt: '恢復預設',
    liveReasoning: 'AI 戰情分析與構想',
    situationLabel: '戰情判讀',
    intentLabel: '戰術構想',
    triggersLabel: '重算觸發條件',
    viewAscii: '檢視送入 AI 的 ASCII 空間編碼',
    squadOrders: '當前小隊指令卡 (懸停可高亮單位)',
    decisionTimeline: '決策歷史時間軸',
    combatLog: '戰場事件紀錄',
    thinking: 'Gemini 戰術推演中...',
    idlePromptHint: '點擊「單步執行」或「開始戰鬥」，AI 指揮官將分析當前網格地形並組織小隊行動。',
    blueVictory: '任務達成：友軍勝利！',
    redVictory: '任務失敗：友軍全滅',
    turnLabel: '回合',
    timeLabel: '時間',
    captureLabel: '佔領進度',
    tileNames: {
      EMPTY: '空地 (.)',
      WALL: '實心牆壁 (#)',
      HALF_COVER: '半高掩體 (=)',
      DIFFICULT: '困難地形 (~)',
      OBJECTIVE: '戰略目標點 (★)',
    } as Record<TileType, string>,
    roleNames: {
      ASSAULT: '突擊手',
      SNIPER: '狙擊手',
      HEAVY: '重裝兵',
    } as Record<UnitRole, string>,
    actionNames: {
      MOVE_TO: '戰術移動',
      TAKE_COVER: '搶佔掩體',
      ENGAGE: '精準接戰',
      SUPPRESS: '火力壓制',
      FLANK: '側翼包抄',
      HOLD_AND_OVERWATCH: '駐守警戒',
    } as Record<ActionType, string>,
  },
  en: {
    appTitle: 'TACTICAL-MIND',
    appSubtitle: 'Generative AI NPC Simulator',
    turnBased: 'Turn-Based',
    realTime: 'Real-Time',
    stepTurn: 'Step Turn',
    autoRun: 'Auto Run',
    startBattle: 'Start',
    pause: 'Pause',
    reset: 'Reset',
    presetLabel: 'Scenario',
    aiEngine: 'AI Engine',
    geminiMode: 'Gemini API',
    mockMode: 'Offline Mock',
    apiKeyBtn: 'API Key',
    apiKeyConfigured: 'Key Ready',
    apiKeyMissing: 'No Key',
    mapTools: 'Map Editor',
    terrainSection: 'Terrain Tiles',
    friendlySection: 'Friendly Squad (AI)',
    enemySection: 'Enemy Units (FSM)',
    overlaysSection: 'Tactical Overlays',
    showOverlays: 'Routes & Fire Arcs',
    showVision: 'Hover LoS & Vision',
    clearWalls: 'Clear Terrain',
    clearUnits: 'Clear Units',
    editHint: 'Tip: Paint or erase tiles even mid-battle to test AI adaptation. Right-click erases.',
    aiBrainTitle: 'AI Commander Reasoning',
    commanderInputPlaceholder: 'Enter tactical directive (e.g., H1 suppress center, A1 flank left...)',
    issueOrder: 'Issue Order',
    promptEditorToggle: 'Expand / Edit Tactical System Prompt',
    promptModified: 'Modified',
    applyPrompt: 'Apply Prompt',
    resetPrompt: 'Reset Default',
    liveReasoning: 'Live Tactical Reasoning',
    situationLabel: 'Assessment',
    intentLabel: 'Tactical Intent',
    triggersLabel: 'Replan Triggers',
    viewAscii: 'Inspect ASCII Spatial Encoding',
    squadOrders: 'Active Squad Orders (Hover to highlight)',
    decisionTimeline: 'Decision Timeline',
    combatLog: 'Combat Log',
    thinking: 'AI Commander reasoning...',
    idlePromptHint: 'Press "Step Turn" or "Start" to have the AI Commander analyze the grid and organize the squad.',
    blueVictory: 'MISSION ACCOMPLISHED: BLUE VICTORY',
    redVictory: 'MISSION FAILED: SQUAD ELIMINATED',
    turnLabel: 'Turn',
    timeLabel: 'Time',
    captureLabel: 'Capture',
    tileNames: {
      EMPTY: 'Open Ground (.)',
      WALL: 'Solid Wall (#)',
      HALF_COVER: 'Half-Cover (=)',
      DIFFICULT: 'Difficult (~)',
      OBJECTIVE: 'Objective (★)',
    } as Record<TileType, string>,
    roleNames: {
      ASSAULT: 'Assault',
      SNIPER: 'Sniper',
      HEAVY: 'Heavy',
    } as Record<UnitRole, string>,
    actionNames: {
      MOVE_TO: 'MOVE_TO',
      TAKE_COVER: 'TAKE_COVER',
      ENGAGE: 'ENGAGE',
      SUPPRESS: 'SUPPRESS',
      FLANK: 'FLANK',
      HOLD_AND_OVERWATCH: 'OVERWATCH',
    } as Record<ActionType, string>,
  },
};
