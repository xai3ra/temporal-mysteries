import React, { useState, useEffect, useRef, useCallback } from 'react';

// ==========================================
// 0. Safe Rendering, Parsing & Utility Helpers
// ==========================================

/**
 * Safely converts any value to a renderable string so objects never crash React.
 */
const safeText = (val) => {
    if (val == null) return '';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
};

/**
 * Strips potential HTML tags from legacy saved messages so we never need dangerouslySetInnerHTML.
 */
const stripHtml = (val) => {
    return safeText(val).replace(/<[^>]*>/g, '');
};

/**
 * Extracts and parses JSON from an LLM response even when wrapped in Markdown fences or prose.
 * Uses \x60 instead of literal backticks to avoid bundler AST parsing conflicts.
 */
const parseJSONSafely = (text) => {
    if (!text) throw new Error('Empty response from AI.');
    const trimmed = String(text).trim();

    try {
        return JSON.parse(trimmed);
    } catch (_) {
        // Attempt stripping fenced code blocks (e.g., ```json ... ```)
        try {
            const fenceRegex = new RegExp('^\\x60{3}[a-z]*\\s*|\\s*\\x60{3}$', 'gi');
            const stripped = trimmed.replace(fenceRegex, '').trim();
            return JSON.parse(stripped);
        } catch (_) {}

        // Attempt slicing from first '{' to last '}'
        try {
            const start = trimmed.indexOf('{');
            const end = trimmed.lastIndexOf('}');
            if (start !== -1 && end !== -1 && start < end) {
                return JSON.parse(trimmed.substring(start, end + 1));
            }
        } catch (_) {}

        throw new Error('Failed to parse valid JSON from AI response.');
    }
};

/**
 * Executes an async operation with silent exponential backoff for transient errors / throttling.
 */
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// ==========================================
// 1. Internationalization Dictionary (i18n) & Model Config
// ==========================================
const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview';
const IMAGE_MODEL = 'gemini-3.1-flash-image';
const TTS_MODEL = 'gemini-2.5-flash-preview-tts';

const uiDict = {
    title: { CN: "时空悬疑录", ESP: "Misterios en el Tiempo", ENG: "Temporal Mysteries" },
    subtitle: { CN: "全模型高自由度引擎", ESP: "Juego de Rol de Alta Libertad", ENG: "High-Freedom LARP Engine"},
    newGame: { CN: "开始新案件", ESP: "Empezar Nuevo Caso", ENG: "Start New Case" },
    loadGame: { CN: "载入本地存档", ESP: "Cargar Partida", ENG: "Load Local Save" },
    noSave: { CN: "暂无本地存档", ESP: "Sin Partida", ENG: "No Local Save" },
    importSave: { CN: "📂 从本地文件导入", ESP: "📂 Importar Archivo", ENG: "📂 Import Save File" },
    exportSave: { CN: "💾 导出当前存档", ESP: "💾 Exportar", ENG: "💾 Export Save" },
    settings: { CN: "API 与引擎设定", ESP: "Ajustes de API", ENG: "API & Engine Settings" },
    langLabel: { CN: "游戏语言 (Language)", ESP: "Idioma del Juego", ENG: "Game Language" },

    setupTitle: { CN: "案件设定", ESP: "Configuración del Caso", ENG: "Case Settings" },
    themeLabel: { CN: "题材风格 / 时代背景", ESP: "Tema / Contexto Histórico", ENG: "Theme / Era Background" },
    btnRandomTheme: { CN: "🎲 随机硬核题材", ESP: "🎲 Generar Idea", ENG: "🎲 Random Theme" },
    themePlaceholder: { CN: "例如：民国上海滩公馆、暴风雪山庄、现代废弃医院...", ESP: "Ej: Mansión aislada, Hospital abandonado...", ENG: "e.g., Snowy mountain villa, abandoned hospital..." },
    themeHint: { CN: "自定义背景，AI 将生成充满阴谋、秘密与错综复杂人际关系的剧本。", ESP: "Personaliza el fondo. La IA generará el mundo.", ENG: "Customize the background. AI will generate the world." },
    npcLabel: { CN: "嫌疑人 / NPC 数量设定", ESP: "Cantidad de Sospechosos", ENG: "Number of Suspects" },
    npcHint: { CN: "决定案件的复杂程度（推荐 4 - 6 人）。", ESP: "Determina la complejidad del caso (4 - 6 recomendado).", ENG: "Determines the complexity of the case (4 - 6 recommended)." },
    diffLabel: { CN: "NPC 狡猾程度 (游戏难度)", ESP: "Dificultad del Juego", ENG: "Game Difficulty" },
    diffEasy: { CN: "简单模式 (NPC心理防线弱，容易被威胁)", ESP: "Fácil (NPCs vulnerables)", ENG: "Easy (NPCs are vulnerable)" },
    diffNormal: { CN: "普通模式 (NPC会试图掩盖自己的秘密)", ESP: "Normal (NPCs ocultan sus secretos)", ENG: "Normal (NPCs hide their secrets)" },
    diffHard: { CN: "困难模式 (NPC极其狡猾，甚至会武力反击)", ESP: "Difícil (NPCs astutos, pueden contraatacar)", ENG: "Hard (NPCs are cunning and may fight back)" },
    btnBack: { CN: "返回", ESP: "Volver", ENG: "Back" },
    btnBuild: { CN: "开始构建世界", ESP: "Construir Mundo", ENG: "Build World" },

    apiProviderLabel: { CN: "API 提供商 (Engine)", ESP: "Proveedor de API", ENG: "API Provider" },
    apiModelLabel: { CN: "选择或输入大模型 (Model)", ESP: "Modelo de IA", ENG: "AI Model" },
    setApiLabel: { CN: "API Key", ESP: "API Key", ENG: "API Key" },
    setApiPlaceholder: { CN: "在此填入对应的 API Key...", ESP: "Introduce tu API Key...", ENG: "Enter your API Key..." },
    setApiHint: { CN: "Gemini 留空则默认使用内置环境 Key。其他厂商必须填写有效 Key。", ESP: "Déjalo en blanco para usar la clave predeterminada de Gemini.", ENG: "Leave blank to use the built-in Gemini runtime key." },
    enableTTSLabel: { CN: "开启智能语音系统 (Enable TTS)", ESP: "Activar Voz (TTS)", ENG: "Enable Voice (TTS)" },
    btnTestApi: { CN: "🔄 验证并获取模型", ESP: "🔄 Validar Modelos", ENG: "🔄 Fetch Models" },
    btnSaveSet: { CN: "保存并返回", ESP: "Guardar y Volver", ENG: "Save & Return" },
    btnBackToList: { CN: "返回列表", ESP: "Volver a la lista", ENG: "Back to List" },
    customModelOpt: { CN: "✏️ 手动输入自定义模型...", ESP: "✏️ Modelo personalizado...", ENG: "✏️ Custom Model Input..." },

    genWorld: { CN: "正在推演错综复杂的案件逻辑...", ESP: "Construyendo el mundo y la lógica...", ENG: "Building world and logic..." },
    genAssets: { CN: "正在渲染视觉场景与人物资产...", ESP: "Renderizando activos multimedia...", ENG: "Rendering visual and audio assets..." },
    genScene: { CN: "正在绘制核心案发场景...", ESP: "Dibujando la escena principal...", ENG: "Painting primary crime scene..." },
    genPortrait: { CN: "正在绘制人物画像：{name}...", ESP: "Dibujando retrato: {name}...", ENG: "Drawing portrait: {name}..." },
    genVoice: { CN: "正在预录语音旁白...", ESP: "Grabando voces...", ENG: "Pre-fetching narration..." },
    evaluating: { CN: "GM 正在演算最终结局...", ESP: "El GM evalúa tu deducción...", ENG: "GM is evaluating your statement..." },
    imgFailed: { CN: "影像受损", ESP: "Imagen Dañada", ENG: "Corrupted" },

    step1: { CN: "请选择你在此次案件中扮演的身份", ESP: "Paso 1: Elige tu rol", ENG: "Choose your role for this case" },
    btnEnter: { CN: "推开大门，踏入现场", ESP: "Entrar a la escena", ENG: "Enter Crime Scene" },
    bgTitle: { CN: "【案件全景与关系网】", ESP: "【Contexto del Caso】", ENG: "【Case Background】" },
    personalBgTitle: { CN: "【你的背景与群像关系】", ESP: "【Tu Fondo y Relaciones】", ENG: "【Your Background & Relations】" },
    secretTitle: { CN: "【专属秘密与任务】", ESP: "【Secreto y Misión】", ENG: "【Secret & Mission】" },

    caseReport: { CN: "命案通报", ESP: "Reporte del Caso", ENG: "Case Report" },
    playerStatus: { CN: "角色", ESP: "Personaje", ENG: "Character" },
    yourRole: { CN: "你的身份", ESP: "Tu Rol", ENG: "Your Role" },
    currLoc: { CN: "当前所在区域", ESP: "Ubicación Actual", ENG: "Current Location" },
    unknown: { CN: "未知", ESP: "Desconocido", ENG: "Unknown" },
    unknownZone: { CN: "未知区域", ESP: "Zona Desconocida", ENG: "Unknown Zone" },

    tabProfile: { CN: "角色档案", ESP: "Perfil", ENG: "Profile" },
    tabChat: { CN: "现场互动", ESP: "Escena", ENG: "Scene" },
    tabTools: { CN: "工具/线索", ESP: "Herramientas", ENG: "Tools" },

    toolMap: { CN: "地图/移动", ESP: "Mapa (Mover)", ENG: "Map (Move)" },
    toolChars: { CN: "人物与关系", ESP: "Personajes y Pistas", ENG: "Chars & Relations" },
    toolArchive: { CN: "案件卷宗", ESP: "Archivo", ENG: "Archive" },
    toolInventory: { CN: "背包物品", ESP: "Inventario", ENG: "Inventory" },
    clickToView: { CN: "点击查看卷宗", ESP: "Clic para ver", ENG: "Click to view" },

    suspicionLevel: { CN: "◈ 对你的警惕度:", ESP: "◈ Sospecha:", ENG: "◈ Suspicion:" },
    inputPlaceholderDial: { CN: "对房间里的人说话，或出示物品 (审问、套话)...", ESP: "Ingresa tu diálogo...", ENG: "Speak to those in the room or show evidence..." },
    inputPlaceholderAct: { CN: "输入动作，如“检查桌子”或“带张三去厨房”...", ESP: "Ingresa tu acción (ej: ir a la cocina)...", ENG: "Enter action (e.g., inspect desk, move to kitchen)..." },
    btnExecute: { CN: "发 送", ESP: "Enviar", ENG: "Send" },

    btnSearch: { CN: "搜查现场", ESP: "Investigar", ENG: "Search Area" },
    btnSolve: { CN: "圆桌结案", ESP: "Mesa Redonda", ENG: "Round Table Solve" },
    btnSaveMenu: { CN: "存档选项", ESP: "Guardar", ENG: "Save Menu" },
    btnSaveGame: { CN: "保存本地进度", ESP: "Guardar Partida", ENG: "Save Local Progress" },
    btnExit: { CN: "退出案件", ESP: "Salir", ENG: "Exit Case" },

    exitTitle: { CN: "确认退出当前案件？", ESP: "¿Salir del caso actual?", ENG: "Leave Current Case?" },
    exitWarn: { CN: "未保存的进度可能会丢失。你可以在退出前先保存进度。", ESP: "El progreso no guardado se perderá. Puedes guardar antes de salir.", ENG: "Unsaved progress may be lost. You can save before returning to the menu." },
    btnSaveAndExit: { CN: "保存并退出", ESP: "Guardar y Salir", ENG: "Save & Exit" },
    btnExitAnyway: { CN: "直接退出", ESP: "Salir sin Guardar", ENG: "Exit Without Saving" },

    mapTitle: { CN: "区域平面图 (点击移动)", ESP: "Mapa Dinámico (Clic para mover)", ENG: "Floor Plan (Click to Move)" },
    charsTitle: { CN: "涉案人物档案", ESP: "Expediente de Personajes", ENG: "Character Files" },
    inventoryTitle: { CN: "背包物品", ESP: "Tu Inventario", ENG: "Your Inventory" },
    inventoryEmpty: { CN: "背包空无一物...", ESP: "Inventario vacío...", ENG: "Inventory is empty..." },
    charsLoc: { CN: "📍 目前位置：", ESP: "📍 Ubicación:", ENG: "📍 Location:" },
    charsRels: { CN: "🔗 公开关系：", ESP: "🔗 Relaciones:", ENG: "🔗 Relations:" },
    charsYou: { CN: "(你)", ESP: "(Tú)", ENG: "(You)" },
    charsDead: { CN: "☠️ (已死亡)", ESP: "☠️ (Muerto)", ENG: "☠️ (Dead)" },
    cluesSub: { CN: "🕵️ 专属线索与情报：", ESP: "🕵️ Pistas asociadas:", ENG: "🕵️ Associated Clues:" },
    clueLabel: { CN: "线索 {n}：", ESP: "Pista {n}: ", ENG: "Clue {n}: " },
    noClues: { CN: "尚未收集到任何线索或推理。", ESP: "Aún no hay pistas.", ENG: "No clues collected yet." },
    reasoning: { CN: "推理记录", ESP: "Deducciones", ENG: "Reasoning Records" },

    archiveTitle: { CN: "机密档案室", ESP: "Archivo Confidencial", ENG: "Confidential Archive" },
    archiveCode: { CN: "案件代号：", ESP: "Código:", ENG: "Case Name:" },
    archiveCorpse: { CN: "核心现场：", ESP: "Escena Principal:", ENG: "Primary Scene:" },
    archiveDesc: { CN: "卷宗概述：", ESP: "Resumen:", ENG: "Summary:" },
    archiveTimeline: { CN: "初始时间线：", ESP: "Línea Temporal Inicial:", ENG: "Initial Timeline:" },

    solveTitle: { CN: "【圆桌结案】存活者集会", ESP: "【Mesa Redonda】Asamblea", ENG: "【Round Table】Survivors Assembly" },
    solveSub: { CN: "基于你搜集到的线索（或你想捏造的谎言），发表你的最终长篇陈述。其他 NPC 将根据各自的视角决定是否相信你。", ESP: "Haz tu declaración final. Los NPCs decidirán si creerte o no.", ENG: "Make your final statement. Surviving NPCs will judge you based on their own secrets." },
    solveHint: { CN: "在此输入你的陈述、指控或谎言...", ESP: "Escribe tu declaración, acusación o mentira...", ENG: "Enter your statement, accusation, or lie..." },
    btnCancel: { CN: "取消", ESP: "Cancelar", ENG: "Cancel" },
    btnSubmit: { CN: "发表陈述", ESP: "Declarar", ENG: "Make Statement" },
    btnEvaluating: { CN: "GM 结算中...", ESP: "Evaluando...", ENG: "Evaluating..." },
    typingReaction: { CN: "正在推演反应...", ESP: "Pensando...", ENG: "Thinking..." },

    modeDial: { CN: "💬 对话", ESP: "💬 Diálogo", ENG: "💬 Talk" },
    modeAct: { CN: "🖐️ 动作", ESP: "🖐️ Acción", ENG: "🖐️ Act" },
    searchDuplicate: { CN: "该区域已被搜查彻底，没有发现新的线索了。", ESP: "Buscaste de nuevo, pero no hay nada más.", ENG: "You searched again, but found nothing new." },
    searchPrefix: { CN: "你在【{loc}】展开彻底搜查。", ESP: "Buscaste a fondo en [{loc}].", ENG: "You thoroughly searched [{loc}]." },

    btnVoicePlay: { CN: "🔊 播放语音", ESP: "🔊 Generar Voz", ENG: "🔊 Generate Voice" },
    btnVoiceLoad: { CN: "⏳ 加载中...", ESP: "⏳ Cargando Voz...", ENG: "⏳ Loading Voice..." },
    btnVoiceErr: { CN: "❌ 语音失败(点击重试)", ESP: "❌ Error de voz (Reintentar)", ENG: "❌ Voice failed (Retry)" },

    roomEmpty: { CN: "空无一人", ESP: "Vacío", ENG: "Empty" },
    arrivedAt: { CN: "你来到了【{loc}】。在场的人有：{npcs}。", ESP: "Llegaste a [{loc}]. Presentes: {npcs}.", ENG: "You arrived at [{loc}]. Present: {npcs}." },

    saveSuccess: { CN: "保存成功！", ESP: "¡Guardado!", ENG: "Saved!" },
    saveFailed: { CN: "保存失败：存储空间受限。", ESP: "Error al guardar.", ENG: "Save failed: storage restricted." },
    importInvalid: { CN: "存档文件格式无效或已损坏。", ESP: "Archivo de guardado inválido.", ENG: "Invalid or corrupted save file." },
    importSuccess: { CN: "存档导入成功！", ESP: "¡Partida importada!", ENG: "Save imported!" },
    genInterrupted: { CN: "生成中断：{msg}。请检查网络或模型设定后重试。", ESP: "Generación interrumpida: {msg}. Inténtalo de nuevo.", ENG: "Generation interrupted: {msg}. Please retry." },
    commError: { CN: "（通信中断：{msg}。您的输入已安全退回，请重试。）", ESP: "(Error de comunicación: {msg}. Tu mensaje se ha restaurado.)", ENG: "(Connection interrupted: {msg}. Your input was restored—please retry.)" },
    searchError: { CN: "搜查中止，通信失败：{msg}", ESP: "Búsqueda interrumpida: {msg}", ENG: "Search failed: {msg}" },
    evalError: { CN: "结局演算失败：{msg}", ESP: "Error al evaluar el final: {msg}", ENG: "Evaluation failed: {msg}" },
    outcomeSuccess: { CN: "结局演算：胜利！", ESP: "¡Éxito! El desenlace es favorable.", ENG: "Outcome: Success!" },
    outcomeFail: { CN: "结局演算：失败...", ESP: "Fracaso... la historia toma un giro oscuro.", ENG: "Outcome: Failure..." },
    outcomeAllDead: { CN: "【全员覆灭结局】 ", ESP: "【Final de Aniquilación】 ", ENG: "【No Survivors Ending】 " },

    customModelHint: { CN: "输入自定义模型名称...", ESP: "Introduce modelo personalizado...", ENG: "Enter custom model..." },
    apiReqKey: { CN: "该提供商需要有效的 API Key", ESP: "Se requiere API Key", ENG: "API Key is required" },
    fetching: { CN: "正在获取模型列表...", ESP: "Obteniendo modelos...", ENG: "Fetching models..." },
    fetchSuccess: { CN: "获取成功！", ESP: "¡Éxito!", ENG: "Fetch success!" },
    fetchEmpty: { CN: "未找到可用模型", ESP: "Sin modelos", ENG: "No models found" },
    fetchError: { CN: "获取失败", ESP: "Error", ENG: "Fetch failed" },
    anthropicNoFetch: { CN: "Anthropic 暂不支持拉取列表，请直接输入模型名。", ESP: "Anthropic no soporta listar modelos.", ENG: "Anthropic doesn't support listing models." },
    corsError: { CN: "网络或跨域错误，请手动输入", ESP: "Error de red/CORS, introduce el modelo manualmente.", ENG: "Network/CORS error—enter model manually." },

    lblEra: { CN: "时代", ESP: "Época", ENG: "Era" },
    lblGenre: { CN: "类型", ESP: "Género", ENG: "Genre" },
    lblStyle: { CN: "画风", ESP: "Estilo", ENG: "Style" },
    optAny: { CN: "随机/任意", ESP: "Cualquiera", ENG: "Any" },

    optEraAncient: { CN: "古代", ESP: "Antiguo", ENG: "Ancient" },
    optEraMedieval: { CN: "中世纪", ESP: "Medieval", ENG: "Medieval" },
    optEraVictorian: { CN: "维多利亚", ESP: "Victoriano", ENG: "Victorian" },
    optEraRepublic: { CN: "民国/1920s", ESP: "Años 20", ENG: "1920s/Republic" },
    optEraRetro: { CN: "八九十年代", ESP: "Años 80/90", ENG: "80s/90s Retro" },
    optEraModern: { CN: "现代", ESP: "Moderno", ENG: "Modern" },
    optEraFuture: { CN: "未来", ESP: "Futuro", ENG: "Future" },
    optEraApocalyptic: { CN: "末日废土", ESP: "Post-apocalíptico", ENG: "Post-Apocalyptic" },

    optGenreSus: { CN: "悬疑", ESP: "Misterio", ENG: "Mystery" },
    optGenreDetective: { CN: "刑侦/硬核", ESP: "Detectivesco", ENG: "Detective/Hardboiled" },
    optGenreThriller: { CN: "惊悚", ESP: "Suspenso", ENG: "Thriller" },
    optGenreHorror: { CN: "恐怖", ESP: "Horror", ENG: "Horror" },
    optGenreSciFi: { CN: "科幻", ESP: "Ciencia Ficción", ENG: "Sci-Fi" },
    optGenreFantasy: { CN: "奇幻/魔幻", ESP: "Fantasía", ENG: "Fantasy" },
    optGenreWuxia: { CN: "武侠/仙侠", ESP: "Wuxia", ENG: "Wuxia/Xianxia" },
    optGenreComedy: { CN: "喜剧/欢乐", ESP: "Comedia", ENG: "Comedy/Joy" },
    optGenreEmotion: { CN: "情感/沉浸", ESP: "Drama/Romance", ENG: "Emotion/Romance" },
    optGenreSurvival: { CN: "生存/大逃杀", ESP: "Supervivencia", ENG: "Survival/Battle Royale" },
    optGenreSpy: { CN: "谍战/阵营", ESP: "Espionaje", ENG: "Spy/Faction" },

    optStyleReal: { CN: "写实/电影", ESP: "Realista", ENG: "Realistic/Cinematic" },
    optStyleAnime: { CN: "二次元/动漫", ESP: "Anime", ENG: "Anime/ACG" },
    optStyleCyber: { CN: "赛博朋克", ESP: "Cyberpunk", ENG: "Cyberpunk" },
    optStyleSteampunk: { CN: "蒸汽朋克", ESP: "Steampunk", ENG: "Steampunk" },
    optStyleGothic: { CN: "哥特/暗黑", ESP: "Gótico", ENG: "Gothic/Dark" },
    optStyleRetro: { CN: "摩登/复古", ESP: "Retro", ENG: "Modern/Retro" },
    optStyleGuFeng: { CN: "唯美古风", ESP: "Clásico", ENG: "Ancient/Wuxia" },
    optStyleNoir: { CN: "黑白/黑色电影", ESP: "Cine Negro", ENG: "Noir/Comic" },
    optStyleWatercolor: { CN: "水彩/油画", ESP: "Acuarela/Óleo", ENG: "Watercolor/Oil" },
    optStyleFairyTale: { CN: "童话/绘本", ESP: "Cuento de Hadas", ENG: "Fairy Tale" }
};

const loc = (key, lang) => uiDict[key]?.[lang] || uiDict[key]?.CN || key;
const getLangName = (langCode) => {
    if (langCode === 'ESP') return '西班牙语 (Spanish)';
    if (langCode === 'ENG') return '英语 (English)';
    return '中文 (Chinese)';
};

const getRandomTheme = (lang) => {
    const themes = {
        CN: [
            "【惊悚/变格】1990年代日本东京废弃的地下生化实验室，处处透着诡异与阴冷。",
            "【悬疑/本格】1920年代英国伦敦大雾中的豪华列车密室，贵族之间暗流涌动。",
            "【恐怖/变格】现代欧洲中世纪风格的吸血鬼古堡寻宝，暴风雪封山。",
            "【刑侦/本格】2000年代香港九龙城寨帮派连环死亡案，仇杀错综复杂。",
            "【喜剧/欢乐】现代加勒比海富豪游艇私人派对上的离奇毒杀案，各怀鬼胎的荒诞闹剧。",
            "【赛博/科幻】2077年夜之城顶层财阀公寓的脑机骇客谋杀，霓虹灯下的高科技犯罪。",
            "【历史/硬核】大明王朝风雨交加的边关客栈命案，东厂与江湖剑客的惊天阴谋。"
        ],
        ENG: [
            "[Thriller] 1990s abandoned underground bio-lab in Tokyo, eerie and cold.",
            "[Mystery] 1920s luxury train locked-room murder in foggy London, nobles hiding dark secrets.",
            "[Horror] Modern treasure hunt inside a snowbound medieval European castle.",
            "[Cyberpunk] 2077 neon-lit corporate penthouse murder via neural hacking.",
            "[Comedy] Bizarre poisoning at a billionaire's Caribbean yacht party."
        ],
        ESP: [
            "[Thriller] Laboratorio subterráneo abandonado en Tokio (Años 90).",
            "[Misterio] Asesinato en cuarto cerrado en un tren de lujo en Londres (Años 20).",
            "[Horror] Búsqueda de tesoro en un castillo medieval aislado por la tormenta.",
            "[Cyberpunk] Asesinato por hackeo neuronal en un ático corporativo (Año 2077).",
            "[Comedia] Extraño envenenamiento en la fiesta de un yate de multimillonarios."
        ]
    };
    const list = themes[lang] || themes.CN;
    return list[Math.floor(Math.random() * list.length)];
};

const MALE_VOICES = ['Charon', 'Orus', 'Iapetus', 'Puck', 'Fenrir'];
const FEMALE_VOICES = ['Kore', 'Leda', 'Aoede', 'Callirrhoe', 'Umbriel', 'Despina'];

const MODEL_OPTIONS = {
    Gemini: ['gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    OpenAI: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'o3-mini'],
    NVIDIA: ['meta/llama-3.3-70b-instruct', 'meta/llama-3.1-405b-instruct', 'meta/llama-3.1-8b-instruct', 'mistralai/mixtral-8x22b-instruct-v0.1'],
    Anthropic: ['claude-3-7-sonnet-latest', 'claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022']
};

const SAVE_KEY = 'temporal_mysteries_save_v22';

// ==========================================
// 2. Local Storage Engine (IndexedDB with In-Memory/localStorage Fallback)
// ==========================================
const memoryFallback = new Map();

const openDB = () =>
    new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB unavailable'));
            return;
        }
        const req = indexedDB.open('LARP_DB_V23', 1);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains('saves')) {
                req.result.createObjectStore('saves');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });

const saveToDB = async (key, val) => {
    try {
        const db = await openDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction('saves', 'readwrite');
            tx.objectStore('saves').put(val, key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        return true;
    } catch (_) {
        try {
            localStorage.setItem(key, JSON.stringify(val));
            return true;
        } catch (__) {
            memoryFallback.set(key, val);
            return false;
        }
    }
};

const loadFromDB = async (key) => {
    try {
        const db = await openDB();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('saves', 'readonly');
            const req = tx.objectStore('saves').get(key);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    } catch (_) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : memoryFallback.get(key) || null;
        } catch (__) {
            return memoryFallback.get(key) || null;
        }
    }
};

// ==========================================
// 3. Universal Multi-Provider LLM Core
// ==========================================
const callUniversalLLM = async (systemPrompt, userPrompt, schema, provider, model, apiKey, temperature = 0.8) => {
    const delays = [1000, 2000, 4000];
    let useSafetyOverrides = true;
    let lastErrorMsg = '';

    for (let i = 0; i < 3; i++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 50000);

        try {
            if (provider === 'Gemini') {
                const chosenModel = apiKey && model && model.trim() ? model.trim() : DEFAULT_GEMINI_MODEL;
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${chosenModel}:generateContent?key=${apiKey || ''}`;

                const payload = {
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    contents: [{
                        parts: [{
                            text: userPrompt + (i > 0 ? `\n[System Note: Retry ${i}. Keep your JSON response concise and strictly valid.]` : '')
                        }]
                    }],
                    generationConfig: {
                        temperature,
                        maxOutputTokens: 8192,
                        responseMimeType: 'application/json',
                        responseSchema: schema
                    }
                };

                // Only attach safety overrides when using a user-supplied Gemini API key
                if (useSafetyOverrides && apiKey) {
                    payload.safetySettings = [
                        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
                        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
                        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
                        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' }
                    ];
                }

                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);

                const data = await response.json();
                if (data.error) {
                    if (data.error.code === 400) useSafetyOverrides = false;
                    throw new Error(data.error.message || `HTTP ${data.error.code}`);
                }

                const textOutput = data?.candidates?.[0]?.content?.parts?.[0]?.text;
                if (!textOutput) {
                    const finishReason = data?.candidates?.[0]?.finishReason;
                    if (finishReason === 'SAFETY') {
                        useSafetyOverrides = false;
                        throw new Error('Blocked by safety filters.');
                    }
                    throw new Error('Empty response from Gemini.');
                }
                return parseJSONSafely(textOutput);
            } else if (provider === 'OpenAI' || provider === 'NVIDIA') {
                const baseUrl = provider === 'OpenAI'
                    ? 'https://api.openai.com/v1/chat/completions'
                    : 'https://integrate.api.nvidia.com/v1/chat/completions';
                const targetModel = model?.trim() || MODEL_OPTIONS[provider][0];
                const unifiedSystem = `${systemPrompt}\n\n[CRITICAL INSTRUCTION] YOU MUST RETURN ONLY RAW VALID JSON EXACTLY MATCHING THIS SCHEMA:\n${JSON.stringify(schema)}`;
                const payload = {
                    model: targetModel,
                    messages: [
                        { role: 'system', content: unifiedSystem },
                        { role: 'user', content: userPrompt }
                    ],
                    temperature
                };
                if (provider === 'OpenAI') {
                    payload.response_format = { type: 'json_object' };
                }
                const response = await fetch(baseUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${apiKey}`
                    },
                    body: JSON.stringify(payload),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);
                const data = await response.json();
                if (data.error) throw new Error(data.error.message);
                return parseJSONSafely(data.choices[0].message.content);
            } else if (provider === 'Anthropic') {
                const targetModel = model?.trim() || MODEL_OPTIONS.Anthropic[0];
                const unifiedSystem = `${systemPrompt}\n\n[CRITICAL INSTRUCTION] YOU MUST RETURN ONLY RAW VALID JSON EXACTLY MATCHING THIS SCHEMA. DO NOT WRAP IN MARKDOWN. START DIRECTLY WITH '{':\n${JSON.stringify(schema)}`;
                const payload = {
                    model: targetModel,
                    max_tokens: 4096,
                    system: unifiedSystem,
                    messages: [{ role: 'user', content: userPrompt }],
                    temperature
                };
                const response = await fetch('https://api.anthropic.com/v1/messages', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-api-key': apiKey,
                        'anthropic-version': '2023-06-01',
                        'anthropic-dangerously-allow-browser': 'true'
                    },
                    body: JSON.stringify(payload),
                    signal: controller.signal
                });
                clearTimeout(timeoutId);
                const data = await response.json();
                if (data.error) throw new Error(data.error.message);
                return parseJSONSafely(data.content[0].text);
            }
        } catch (error) {
            clearTimeout(timeoutId);
            lastErrorMsg = error.name === 'AbortError' ? 'API Request Timed Out' : error.message;
            if (i === 2) throw new Error(lastErrorMsg);
            await sleep(delays[i]);
        }
    }
    throw new Error(lastErrorMsg || 'Unknown API Error');
};

// ==========================================
// 3.5 Fallback SVG Art & Gemini 3.1 Flash Image Generation
// ==========================================
const createSilhouetteUrl = (name = '') => {
    const initial = safeText(name).trim().charAt(0).toUpperCase() || '?';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320">
        <defs>
            <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#eaddcd"/>
                <stop offset="100%" stop-color="#cbb8a1"/>
            </linearGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#g)"/>
        <rect x="10" y="10" width="220" height="300" fill="none" stroke="#1a1a1a" stroke-width="2" opacity="0.35"/>
        <circle cx="120" cy="118" r="46" fill="#1a1a1a" opacity="0.72"/>
        <path d="M35 305 Q 120 185 205 305 Z" fill="#1a1a1a" opacity="0.72"/>
        <text x="120" y="132" font-family="serif" font-size="38" font-weight="bold" fill="#f4f0ec" text-anchor="middle">${initial}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const createSceneFallbackUrl = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
        <rect width="100%" height="100%" fill="#1e1b18"/>
        <g stroke="#eaddcd" stroke-opacity="0.18" fill="none">
            <path d="M0 280 L640 280"/>
            <path d="M120 0 L120 360 M320 0 L320 360 M520 0 L520 360"/>
            <rect x="210" y="70" width="220" height="170" stroke-width="2"/>
            <circle cx="320" cy="155" r="48" stroke-width="2" stroke-dasharray="6 4"/>
        </g>
        <text x="320" y="325" font-family="serif" font-size="22" letter-spacing="6" fill="#eaddcd" opacity="0.65" text-anchor="middle">CONFIDENTIAL ARCHIVE</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

/**
 * Generates artwork using Gemini 3.1 Flash Image via generateContent.
 * Uses progressive safe prompts and silent exponential backoff.
 */
const generateImageWithRetry = async (basePrompt, safePrompt, userApiKey, aspectRatio = '3:4', fallbackUrl = null, identityAnchor = '') => {
    const apiKey = userApiKey || '';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent?key=${apiKey}`;

    const isScene = aspectRatio === '16:9';
    // Fallback prompts must preserve who this is (ethnicity/origin, age, gender, era clothing).
    // Degrading to a generic "man/woman" makes the image model default to Western faces
    // that clash with the story (e.g. Chinese characters in a Chinese setting).
    const anchor = safeText(identityAnchor).trim();

    const prompts = isScene
        ? [
              basePrompt,
              safePrompt,
              'Atmospheric architectural interior concept art, moody cinematic lighting, dramatic shadows. Strictly no text, no watermark, no people.'
          ]
        : [
              basePrompt,
              safePrompt,
              `Detailed portrait illustration of ${anchor || 'the character described earlier'}, era-appropriate attire, calm expression, cinematic lighting, concept art. Facial features, hair and clothing must match that description exactly. Strictly no text, no watermark.`,
              `Minimalist vintage oil portrait of ${anchor || 'the character described earlier'}. Facial features and clothing must match that description exactly. No text.`
          ];

    for (let pIdx = 0; pIdx < prompts.length; pIdx++) {
        const payload = {
            contents: [{ role: 'user', parts: [{ text: prompts[pIdx] }] }],
            generationConfig: {
                responseModalities: ['IMAGE'],
                imageConfig: { aspectRatio }
            }
        };

        for (let retry = 0; retry < 3; retry++) {
            try {
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await response.json();

                if (data.error) {
                    if (data.error.code === 429 || data.error.code >= 500) {
                        await sleep(1500 * Math.pow(2, retry));
                        continue;
                    }
                    break;
                }

                const imagePart = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
                if (imagePart?.inlineData?.data) {
                    const mime = imagePart.inlineData.mimeType || 'image/png';
                    return `data:${mime};base64,${imagePart.inlineData.data}`;
                }
                break;
            } catch (_) {
                if (retry < 2) {
                    await sleep(1200 * Math.pow(2, retry));
                }
            }
        }
    }
    return fallbackUrl || (isScene ? createSceneFallbackUrl() : createSilhouetteUrl());
};

// ==========================================
// 3.6 TTS PCM16 -> WAV Conversion & Fetcher
// ==========================================
const base64ToWavBlobUrl = (base64, sampleRate = 24000) => {
    const binaryString = atob(base64);
    const dataSize = binaryString.length - (binaryString.length % 2);
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeString = (offset, string) => {
        for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    for (let i = 0; i < dataSize; i++) {
        view.setUint8(44 + i, binaryString.charCodeAt(i));
    }
    return URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
};

const fetchTTSAudioUrl = async (textToSpeak, lang, userApiKey, voiceName, isSystem) => {
    if (!textToSpeak || textToSpeak.trim() === '') return null;
    const apiKey = userApiKey || '';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${apiKey}`;

    const prefix = isSystem
        ? (lang === 'CN' ? '用深沉、悬疑、跌宕起伏的专业旁白语气朗读以下内容：' :
           lang === 'ESP' ? 'Lee lo siguiente con una voz de narrador profunda, dramática y misteriosa: ' :
           'Read the following in a deep, dramatic, and mysterious storyteller voice: ')
        : (lang === 'CN' ? '用符合该角色设定的沉浸式对话语气说：' :
           lang === 'ESP' ? 'Habla naturalmente y con emoción en personaje: ' :
           'Speak naturally and emotionally in character: ');

    const payload = {
        contents: [{ parts: [{ text: prefix + textToSpeak }] }],
        generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } }
            }
        },
        model: TTS_MODEL
    };

    for (let retry = 0; retry < 3; retry++) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await response.json();
            if (data.error) {
                if (data.error.code === 429 || data.error.code >= 500) {
                    await sleep(1000 * Math.pow(2, retry));
                    continue;
                }
                return null;
            }

            const inlineData = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            if (!inlineData?.data) return null;
            const rateMatch = inlineData.mimeType?.match(/rate=(\d+)/);
            const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
            return base64ToWavBlobUrl(inlineData.data, sampleRate);
        } catch (_) {
            if (retry < 2) await sleep(1000 * Math.pow(2, retry));
        }
    }
    return null;
};

const AudioPlayer = ({ audioUrl, autoPlay = false }) => {
    if (!audioUrl) return null;
    const handlePlay = (e) => {
        const audios = document.getElementsByTagName('audio');
        for (let i = 0; i < audios.length; i++) {
            if (audios[i] !== e.target) audios[i].pause();
        }
    };
    return (
        <audio
            controls
            autoPlay={autoPlay}
            onPlay={handlePlay}
            src={audioUrl}
            style={{ width: '100%', height: '38px', marginTop: '10px', outline: 'none', borderRadius: '4px' }}
            ref={(el) => { if (el) el.playbackRate = 1.1; }}
        />
    );
};

const VoicePlayer = ({ text, lang, apiKey, voiceName = 'Fenrir', isSystem = true, prefetchedUrl = null, enabled = true, isDark = false, autoPlay = false }) => {
    const [audioUrl, setAudioUrl] = useState(prefetchedUrl);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);

    useEffect(() => {
        if (prefetchedUrl) setAudioUrl(prefetchedUrl);
    }, [prefetchedUrl]);

    const handleGenerate = async () => {
        if (loading || audioUrl) return;
        setLoading(true);
        setError(false);
        try {
            const url = await fetchTTSAudioUrl(text, lang, apiKey, voiceName, isSystem);
            if (url) setAudioUrl(url);
            else setError(true);
        } catch (_) {
            setError(true);
        } finally {
            setLoading(false);
        }
    };

    if (!enabled) return null;
    if (audioUrl) return <AudioPlayer audioUrl={audioUrl} autoPlay={autoPlay} />;

    return (
        <button
            className={`voice-btn ${isDark ? 'dark' : ''}`}
            onClick={handleGenerate}
            disabled={loading}
            style={{ marginTop: '10px' }}
        >
            {loading ? loc('btnVoiceLoad', lang) : error ? loc('btnVoiceErr', lang) : loc('btnVoicePlay', lang)}
        </button>
    );
};

// ==========================================
// 4. Core Business Logic (Scenario, Interaction, Search, Evaluation)
// ==========================================
const generateRandomThemeLLM = async (provider, model, apiKey, lang, era, genre, style) => {
    const langPrompt = getLangName(lang);
    const system = `你是一个专业的硬核剧本杀创作者。请使用【${langPrompt}】输出。`;
    const user = `请给我构思一个包含丰富细节的剧本杀时代背景、地点和题材风格。
要求：
1. 题材必须严格符合以下设定：时代【${era}】、类型【${genre}】、画风【${style}】。如果是任意则自由发散。
2. 描述需包含50-100字左右的细节，交代清楚该类型的风格、氛围和具体地点。`;
    const schema = {
        type: 'OBJECT',
        properties: { theme: { type: 'STRING' } },
        required: ['theme']
    };
    const res = await callUniversalLLM(system, user, schema, provider, model, apiKey, 0.9);
    return res?.theme || getRandomTheme(lang);
};

const generateLARPScenario = async (provider, model, apiKey, customTheme, language, npcCount) => {
    const langPrompt = getLangName(language);
    const system = `你是一个顶级的硬核悬疑剧本杀作者。请构思一个具有深度群像脉络的悬疑谜案。
【强制要求】
1. 必须加入红鲱鱼（干扰项）和复杂的副线剧情（图谋财产、复仇、隐瞒旧罪等）。
2. 【严格世界观与逻辑关系】：严格基于用户提供的世界观设定，建立绝对严密的人物关系网。严禁同一对NPC之间出现自相矛盾的身份！
3. 【群像深度】：每个角色必须与其他至少2名角色产生深刻的血缘、仇恨、情爱或利益纠葛，并在 personal_background 和 secret_mission 中详细写出暗线与把柄。
4. 【主观沉浸视角(绝对强制)】：personal_background 和 secret_mission 必须完全采用该角色的绝对主观视角书写，绝对严禁出现任何上帝视角的括号备注。
5. 【角色分散原则】：在案发初始阶段，尽量将所有角色分散在不同的房间（locations 中每个房间尽量只分配 1 人）。
6. 【背景故事(background)】：包含谁先发现现场、众人聚齐原因及表面关系网，严禁剧透深层秘密！
7. 【生图一致性与安全规范（极重要，画像与故事对不上是最严重的出戏）】：
   - 先根据世界观设定、地点、时代和人物姓名，确定故事发生的国家/地区与人物族群构成，写进 visual_bible（纯英文）：国家/地区、年代、当地建筑与服饰风格、全体角色的族群/国籍构成。除非剧情明确写了某人是外国人或混血，否则本地角色必须与故事所在地的人群一致（例如中文姓名+中国地点=中国人长相，严禁生成欧美面孔；西班牙地点=西班牙/地中海面孔）。
   - 每个角色必须填写 appearance_anchor（纯英文，一句话）：明确写出族群/国籍、性别、具体年龄段、发型发色、体型与时代服饰，例如 "Han Chinese man in his late 60s, short grey hair, weathered face, worn dark-green padded work jacket from 2008 China"。严禁只写 "a man / a woman / an old man" 这类没有族群信息的泛称。
   - visual_prompt（纯英文）必须以 appearance_anchor 原句开头，再补充独特面貌、表情、职业道具与气质，拒绝千篇一律；scene_visual_prompt 必须写明国家/地区与年代的建筑、陈设特征。
   - 年龄必须与 desc 一致（工作三十年的人不能是年轻人，即将退休的人不能是中年人，年轻角色不能显老）。
   - 严禁出现武器、血、暴力等危险词。
8. 【时间线】：提供 3-4 条案发前的公开初始时间线 (initial_timeline)。
务必全程使用【${langPrompt}】输出。`;

    const user = `世界观设定：【${customTheme}】。生成包含 ${npcCount} 个角色的剧本设定。`;
    const schema = {
        type: 'OBJECT',
        properties: {
            background: { type: 'STRING', description: '案件前情提要：谁先发现现场、众人聚齐原因及表面关系网。' },
            truth: { type: 'STRING', description: '案件绝对真相（系统内定不可见）。' },
            caseName: { type: 'STRING', description: '案件名称' },
            corpse_location: { type: 'STRING', description: '核心案发现场所在的具体房间名称（必须存在于locations中）' },
            visual_bible: { type: 'STRING', description: '纯英文视觉圣经：故事国家/地区、年代、建筑与服饰风格、全体角色的族群/国籍构成。所有画像与场景图必须遵守。' },
            scene_visual_prompt: { type: 'STRING', description: '纯英文纯场景提示词，必须写明国家/地区与年代的建筑陈设特征，无人物无危险词。' },
            initial_timeline: {
                type: 'ARRAY',
                description: '案发前的公开时间线事件（3-4条）',
                items: {
                    type: 'OBJECT',
                    properties: {
                        time: { type: 'STRING', description: '如 21:00' },
                        event: { type: 'STRING', description: '公开事件描述' }
                    },
                    required: ['time', 'event']
                }
            },
            locations: {
                type: 'ARRAY',
                description: '案发地图分布（至少与角色数量相等或更多）。',
                items: {
                    type: 'OBJECT',
                    properties: {
                        name: { type: 'STRING' },
                        zone: { type: 'STRING', description: '所属楼层或大区，如：一楼、二楼、地下室、主院。' },
                        grid_position: { type: 'STRING', description: '必须为：西北、正北、东北、正西、中心、正东、西南、正南、东南之一' }
                    },
                    required: ['name', 'zone', 'grid_position']
                }
            },
            roles: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: {
                        id: { type: 'STRING', description: '简写英文id' },
                        name: { type: 'STRING' },
                        gender: { type: 'STRING', description: '男/女 或 Male/Female' },
                        appearance_anchor: { type: 'STRING', description: '纯英文一句话身份锚点：族群/国籍+性别+具体年龄段+发型发色+体型+时代服饰，如 "Han Chinese woman in her early 30s, black bob hair, dark wool coat from 2008 China"。严禁只写 a man/a woman。' },
                        visual_prompt: { type: 'STRING', description: '纯英文外貌与服饰描写，必须以 appearance_anchor 原句开头，无危险词。' },
                        desc: { type: 'STRING', description: '公开表面人设' },
                        public_relations: { type: 'STRING', description: '公开表面关系与传闻' },
                        personal_background: { type: 'STRING', description: '绝对主观视角的个人身世与隐秘关系' },
                        secret_mission: { type: 'STRING', description: '绝对主观视角的秘密与把柄任务' },
                        location: { type: 'STRING', description: '必须填写 locations 中存在的房间名' }
                    },
                    required: ['id', 'name', 'gender', 'appearance_anchor', 'visual_prompt', 'desc', 'public_relations', 'personal_background', 'secret_mission', 'location']
                }
            }
        },
        required: ['background', 'truth', 'caseName', 'corpse_location', 'visual_bible', 'scene_visual_prompt', 'initial_timeline', 'locations', 'roles']
    };
    return await callUniversalLLM(system, user, schema, provider, model, apiKey, 0.9);
};

const interactWithNPC = async (
    playerMessage,
    interactionMode,
    npcStates,
    playerLocation,
    chatHistory,
    playerRole,
    scenarioData,
    provider,
    model,
    apiKey,
    difficulty,
    language,
    clues,
    inventory
) => {
    const langPrompt = getLangName(language);
    const recentHistory = chatHistory.slice(-8).map((msg) => {
        const parts = [];
        if (msg.actionDesc) parts.push(`(${msg.actionDesc})`);
        if (msg.texts?.length) parts.push(...msg.texts.map(stripHtml));
        let textStr = parts.join(' ');
        if (textStr.length > 260) textStr = textStr.substring(0, 260) + '...';
        const speakerLabel = msg.type === 'player' ? playerRole?.name : msg.type === 'npc' ? safeText(msg.tag) : 'GM';
        return `[${speakerLabel}]: ${textStr}`;
    }).join('\n');

    const presentNpcs = (scenarioData?.roles || []).filter(
        (r) => r.id !== playerRole?.id && npcStates?.[r.id]?.location === playerLocation && !npcStates?.[r.id]?.isDead
    );
    const presentNpcsContext = presentNpcs.length > 0
        ? presentNpcs.map((n) => `ID: ${n.id} (姓名: ${n.name}, 警惕度: ${npcStates[n.id]?.suspicion || 0}%)`).join('; ')
        : '空无一人';

    const validLocs = (scenarioData?.locations || []).map((l) => l.name).join(', ');
    const modePrompt = interactionMode === 'action'
        ? '【动作模式】角色正在进行物理动作（给予物品、检查、威胁、转移地点）。GM在 system_narration 客观描述动作结果，NPC在 speeches 做出反应。'
        : '【对话模式】角色正在言语交谈。在场NPC通过 speeches 回应，纯对话时 system_narration 留空。';

    const system = `你是剧本杀上帝视角GM。
【严格规则】
1. 当前位置：【${playerLocation}】。在场NPC：${presentNpcsContext}。可用地图区域：[${validLocs}]。交互发起者：【${playerRole?.name}】。
2. ${modePrompt}
3. 【NPC回应】：在场NPC在 speeches 数组中回应，每个NPC最多一个对象，text 字段不可为空。
4. 【精准ID】：所有 npc_id 必须严格填写英文ID。
5. 【专属秘密】：结合角色把柄与防线回应；难度为【${difficulty}】。
6. 【严禁出戏】：严禁使用“玩家(Player)”一词，必须直接称呼【${playerRole?.name}】。
7. 【GM旁白极简】：纯对话交流时 system_narration 必须输出 ""。
8. 【防重复物品】：当前已拥有物品：[${inventory.length > 0 ? inventory.join(', ') : '无'}]。绝不重复给予相同物品！
9. 【位置同步】：如动作导致NPC或角色转移地点，必须填入有效区域名称到 npc_movements / player_new_location。
10. 【信息隔离】：每个NPC只知道自己的背景、秘密及公开信息，严禁泄露他人未公开秘密。
11. 【物品简称】：新增物品名称不超过10个字。
12. 全程使用【${langPrompt}】输出！`;

    const user = `【系统真相参考】\n${scenarioData?.truth}\n\n当前掌握线索：${(clues || []).map((c) => safeText(c.text)).join('; ')}\n\n【近期历史】\n${recentHistory}\n\n【输入】\n${playerRole?.name}: [${interactionMode}] ${playerMessage}`;

    const schema = {
        type: 'OBJECT',
        properties: {
            thought: { type: 'STRING' },
            system_narration: { type: 'STRING' },
            speeches: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: {
                        npc_id: { type: 'STRING' },
                        action_desc: { type: 'STRING' },
                        text: { type: 'STRING' }
                    },
                    required: ['npc_id', 'action_desc', 'text']
                }
            },
            suspicion_changes: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: { npc_id: { type: 'STRING' }, change: { type: 'INTEGER' } },
                    required: ['npc_id', 'change']
                }
            },
            dead_npcs: { type: 'ARRAY', items: { type: 'STRING' } },
            npc_movements: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: { npc_id: { type: 'STRING' }, new_location: { type: 'STRING' } },
                    required: ['npc_id', 'new_location']
                }
            },
            player_new_location: { type: 'STRING' },
            items_gained: { type: 'ARRAY', items: { type: 'STRING' } },
            items_lost: { type: 'ARRAY', items: { type: 'STRING' } },
            discovered_clues: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: {
                        text: { type: 'STRING' },
                        related_npc_id: { type: 'STRING', description: "特定NPC的英文ID，若为公共线索则填 'all'" }
                    },
                    required: ['text', 'related_npc_id']
                }
            }
        },
        required: [
            'thought',
            'speeches',
            'system_narration',
            'suspicion_changes',
            'dead_npcs',
            'npc_movements',
            'player_new_location',
            'items_gained',
            'items_lost',
            'discovered_clues'
        ]
    };

    try {
        return await callUniversalLLM(system, user, schema, provider, model, apiKey, difficulty === 'hard' ? 0.9 : 0.7);
    } catch (e) {
        return { isError: true, msg: e.message };
    }
};

const searchLocation = async (scenarioData, playerLocation, playerRole, provider, model, apiKey, language) => {
    const langPrompt = getLangName(language);
    const validIds = (scenarioData?.roles || []).map((r) => `${r.id}(${r.name})`).join(', ');
    const system = `你是剧本杀GM。角色【${playerRole?.name}】正在搜证。结合【绝对真相】，使用【${langPrompt}】生成客观描述。
可用角色ID：[${validIds}]。
若发现的线索明确指向某位NPC的私密痕迹或把柄，在 related_npc_id 填入对应英文ID（不要剧透真相，只归档至线索面板）；若为公共或场景全局线索，填 'all'。严禁出现“玩家”二字。`;
    const user = `真相参考：${scenarioData?.truth}\n当前搜查区域：【${playerLocation}】。请描述【${playerRole?.name}】的搜查过程，并提取一条关键线索或物品。`;
    const schema = {
        type: 'OBJECT',
        properties: {
            description: { type: 'STRING' },
            key_clue: { type: 'STRING' },
            related_npc_id: { type: 'STRING', description: "对应NPC的英文ID，或 'all'" },
            item_found: { type: 'STRING', description: '可疑物品简称（不超过10字），无则留空' }
        },
        required: ['description', 'key_clue', 'related_npc_id', 'item_found']
    };
    return await callUniversalLLM(system, user, schema, provider, model, apiKey, 0.8);
};

const evaluateSolution = async (scenarioData, playerDeduction, npcStates, playerRole, provider, model, apiKey, language) => {
    const langPrompt = getLangName(language);
    const survivingNPCs = (scenarioData?.roles || []).filter(
        (r) => r.id !== playerRole?.id && npcStates?.[r.id] && !npcStates[r.id].isDead
    );

    let system = '';
    let user = '';
    if (survivingNPCs.length === 0) {
        system = `你是命运引擎GM。当前角色在此案中消灭了所有NPC！这是终局旁白。全程使用【${langPrompt}】，严禁出现“玩家”二字。`;
        user = `真相：${scenarioData?.truth}\n发言者（${playerRole?.name}）陈述：${playerDeduction}\n所有相关者均已身亡。请给出震撼的终局旁白。`;
    } else {
        const npcContext = survivingNPCs.map((r) => `${r.name} (警惕度: ${npcStates[r.id]?.suspicion || 0}%)`).join(', ');
        system = `你是命运引擎GM。当前角色正进行结案陈词。发言者是【${playerRole?.name}】，存活听众：${npcContext}。NPC们根据各自的秘密视角决定是否相信并做出反应。全程使用【${langPrompt}】，严禁出现“玩家”二字。`;
        user = `真相：${scenarioData?.truth}\n听众NPC：${npcContext}\n发言者（${playerRole?.name}）陈述：${playerDeduction}\n给出最终结局。`;
    }

    const schema = {
        type: 'OBJECT',
        properties: {
            npc_reactions: { type: 'STRING', description: survivingNPCs.length === 0 ? '留空' : '存活NPC的反应与对白' },
            ending_story: { type: 'STRING', description: '结局客观旁白' },
            success: { type: 'BOOLEAN' }
        },
        required: ['npc_reactions', 'ending_story', 'success']
    };
    return await callUniversalLLM(system, user, schema, provider, model, apiKey, 0.7);
};

// ==========================================
// 5. CSS Styles (Vintage Noir Dossier + Full Responsiveness)
// ==========================================
const styles = `
    @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;800&family=Noto+Serif+SC:wght@400;700&display=swap');

    :root {
        --bg-color: #eaddcd;
        --fg-color: #1a1a1a;
        --white: #f4f0ec;
        --font-main: -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Noto Serif SC", Arial, sans-serif;
        --crimson: #8a1c1c;
        --forest: #1f5f35;
        --bronze-mid: #5a5a5a;
    }

    * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
    }

    html, body, #root {
        background-color: var(--bg-color);
        color: var(--fg-color);
        font-family: var(--font-main);
        width: 100%;
        height: 100%;
        overflow: hidden;
    }

    .app-shell {
        width: 100%;
        height: 100vh;
        height: 100dvh;
        display: flex;
        flex-direction: column;
        background-color: var(--bg-color);
        background-image: radial-gradient(rgba(26, 26, 26, 0.04) 1px, transparent 0);
        background-size: 20px 20px;
        overflow: hidden;
    }

    /* Mobile Tab Bar (hidden on desktop) */
    .mobile-tabs {
        display: none;
        border-bottom: 2px solid var(--fg-color);
        background: var(--white);
        flex-shrink: 0;
        z-index: 15;
    }
    .mobile-tab-btn {
        flex: 1;
        padding: 0.75rem 0.5rem;
        border: none;
        border-right: 1px solid var(--fg-color);
        background: transparent;
        color: var(--fg-color);
        font-weight: 800;
        font-size: 0.85rem;
        cursor: pointer;
        transition: background 0.2s, color 0.2s;
    }
    .mobile-tab-btn:last-child { border-right: none; }
    .mobile-tab-btn.active {
        background: var(--fg-color);
        color: var(--bg-color);
    }

    .layout-grid {
        display: grid;
        grid-template-columns: 270px 1fr 270px;
        gap: 1.25rem;
        padding: 1.25rem;
        flex: 1;
        min-height: 0;
        position: relative;
        z-index: 10;
    }

    .bronze-frame {
        background: transparent;
        border: 2px solid var(--fg-color);
        position: relative;
    }
    .brass-tag {
        background: var(--fg-color);
        color: var(--bg-color);
        padding: 4px 12px;
        font-weight: 800;
        font-size: 0.78rem;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        position: absolute;
        top: -13px;
        left: -2px;
        z-index: 2;
        max-width: calc(100% - 12px);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .col-left, .col-right {
        display: flex;
        flex-direction: column;
        gap: 1.25rem;
        overflow-y: auto;
        overflow-x: hidden;
        min-height: 0;
        padding-right: 4px;
    }

    .custom-scroll::-webkit-scrollbar,
    .col-left::-webkit-scrollbar,
    .col-right::-webkit-scrollbar {
        width: 5px;
    }
    .custom-scroll::-webkit-scrollbar-thumb,
    .col-left::-webkit-scrollbar-thumb,
    .col-right::-webkit-scrollbar-thumb {
        background: var(--fg-color);
    }

    .missing-notice {
        background: var(--white);
        padding: 1.15rem 0.9rem;
        position: relative;
        border: 2px solid var(--fg-color);
        flex-shrink: 0;
        box-shadow: 4px 4px 0 rgba(26, 26, 26, 0.12);
    }
    .missing-title {
        font-size: 1.4rem;
        font-weight: 900;
        line-height: 1.25;
        font-family: 'Cinzel', 'Noto Serif SC', serif;
        text-align: center;
        word-break: break-word;
    }

    .player-status {
        flex-grow: 1;
        padding: 1.25rem 1rem;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        overflow-y: auto;
        overflow-x: hidden;
        min-height: 0;
        background: rgba(244, 240, 236, 0.45);
    }
    .status-title {
        font-size: 1.25rem;
        margin-bottom: 1rem;
        font-weight: 900;
        border-bottom: 2px solid var(--fg-color);
        width: 100%;
        padding-bottom: 0.4rem;
        flex-shrink: 0;
    }

    .portrait-container {
        width: 100%;
        height: 210px;
        border: 2px solid var(--fg-color);
        margin-bottom: 1rem;
        background: var(--white);
        display: flex;
        justify-content: center;
        align-items: center;
        overflow: hidden;
        position: relative;
        flex-shrink: 0;
    }
    .portrait-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center top;
        filter: sepia(20%) contrast(108%);
    }
    .portrait-failed {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        background: #d8cebe;
        color: #555;
        font-weight: bold;
        font-size: 0.85rem;
    }

    .stats-block { width: 100%; flex-shrink: 0; }
    .stat-row {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        margin-bottom: 0.85rem;
        border-bottom: 1px solid var(--fg-color);
        padding-bottom: 0.45rem;
    }
    .stat-label {
        font-size: 0.78rem;
        font-weight: 800;
        text-transform: uppercase;
        margin-bottom: 0.25rem;
        display: block;
    }
    .stat-value { font-size: 1.1rem; font-weight: 900; }

    .col-center {
        background: rgba(244, 240, 236, 0.28);
        border: 2px solid var(--fg-color);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        position: relative;
        min-height: 0;
    }
    .chat-scroll-area {
        flex-grow: 1;
        overflow-y: auto;
        padding: 1.5rem 1.25rem 1.25rem;
    }
    .chat-scroll-area::-webkit-scrollbar { width: 7px; }
    .chat-scroll-area::-webkit-scrollbar-track { background: var(--bg-color); border-left: 1px solid var(--fg-color); }
    .chat-scroll-area::-webkit-scrollbar-thumb { background: var(--fg-color); }

    .message {
        position: relative;
        padding: 1.25rem 1.25rem 1.15rem;
        margin-bottom: 1.9rem;
        line-height: 1.65;
        font-size: 1rem;
        border: 2px solid var(--fg-color);
        background: var(--white);
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        box-shadow: 3px 3px 0 rgba(26, 26, 26, 0.08);
    }
    .msg-gm {
        background: var(--fg-color);
        color: var(--bg-color);
        border: 2px solid var(--fg-color);
    }
    .msg-gm .brass-tag {
        background: var(--bg-color);
        color: var(--fg-color);
        border: 1px solid var(--fg-color);
    }
    .chinese-text.highlight {
        color: #f8d7d7;
        border-left: 4px solid var(--crimson);
        padding: 0.65rem 0.9rem;
        margin-top: 0.35rem;
        font-weight: 700;
        background: rgba(138, 28, 28, 0.35);
    }
    .msg-npc {
        background: var(--white);
        color: var(--fg-color);
    }
    .msg-player {
        background: rgba(234, 221, 205, 0.9);
        border-left: 6px solid var(--fg-color);
        margin-left: 8%;
        color: var(--fg-color);
    }
    .msg-player .brass-tag {
        right: -2px;
        left: auto;
        background: var(--fg-color);
        color: var(--bg-color);
    }

    .npc-header-badge {
        position: absolute;
        top: -38px;
        left: -10px;
        z-index: 5;
        display: flex;
        align-items: flex-end;
        gap: 6px;
    }
    .npc-avatar-float {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        border: 2px solid var(--fg-color);
        object-fit: cover;
        object-position: center top;
        background: #d8cebe;
        filter: sepia(18%);
        box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.25);
        flex-shrink: 0;
    }

    .suspicion-label {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        border: 2px solid var(--fg-color);
        background: var(--bg-color);
        padding: 3px 10px;
        margin-top: 0.4rem;
        margin-right: auto;
    }
    .suspicion-text {
        font-size: 0.78rem;
        font-weight: 800;
        text-transform: uppercase;
    }
    .suspicion-value {
        font-size: 1.05rem;
        font-weight: 900;
        transition: color 0.3s, transform 0.3s;
    }
    .suspicion-delta {
        font-size: 0.78rem;
        font-weight: 900;
        padding: 1px 6px;
        border-radius: 3px;
    }
    .delta-up { background: rgba(138, 28, 28, 0.15); color: var(--crimson); }
    .delta-down { background: rgba(31, 95, 53, 0.15); color: var(--forest); }

    @keyframes flashText {
        0% { color: var(--fg-color); transform: scale(1); }
        50% { color: var(--crimson); transform: scale(1.22); }
        100% { color: var(--fg-color); transform: scale(1); }
    }
    .flash-active { animation: flashText 0.6s ease-out; color: var(--crimson); }

    .chinese-text { text-indent: 0; margin: 0; white-space: pre-wrap; word-break: break-word; }

    .voice-btn {
        background: transparent;
        border: 1.5px solid var(--fg-color);
        color: var(--fg-color);
        padding: 6px 12px;
        font-size: 0.85rem;
        font-weight: 700;
        cursor: pointer;
        border-radius: 4px;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        align-self: flex-start;
        font-family: var(--font-main);
        transition: all 0.2s;
    }
    .voice-btn.dark {
        border-color: var(--bg-color);
        color: var(--bg-color);
    }
    .voice-btn:hover:not(:disabled) { background: rgba(26, 26, 26, 0.1); }
    .voice-btn.dark:hover:not(:disabled) { background: rgba(234, 221, 205, 0.2); }
    .voice-btn:disabled { opacity: 0.5; cursor: not-allowed; }

    .input-area {
        border-top: 2px solid var(--fg-color);
        background: var(--bg-color);
        padding: 0.85rem;
        display: flex;
        gap: 0.75rem;
        align-items: stretch;
        flex-shrink: 0;
    }
    .mode-toggle {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 0.45rem;
        flex-shrink: 0;
    }
    .mode-btn {
        padding: 0.45rem 0.65rem;
        border: 2px solid var(--fg-color);
        background: var(--white);
        color: var(--fg-color);
        font-weight: 800;
        cursor: pointer;
        transition: all 0.18s;
        white-space: nowrap;
        font-size: 0.85rem;
    }
    .mode-btn.active {
        background: var(--fg-color);
        color: var(--bg-color);
        box-shadow: 2px 2px 0 var(--crimson);
        transform: translate(-1px, -1px);
    }
    .chat-input {
        flex-grow: 1;
        min-width: 0;
        min-height: 68px;
        background: var(--white);
        border: 2px solid var(--fg-color);
        padding: 0.65rem 0.85rem;
        font-family: var(--font-main);
        font-size: 0.98rem;
        outline: none;
        color: var(--fg-color);
        transition: box-shadow 0.2s, transform 0.2s;
        resize: none;
    }
    .chat-input:focus {
        box-shadow: 4px 4px 0 var(--fg-color);
        transform: translate(-1px, -1px);
    }
    .send-btn {
        background: var(--fg-color);
        color: var(--bg-color);
        border: 2px solid var(--fg-color);
        padding: 0 1.25rem;
        font-family: var(--font-main);
        font-weight: 800;
        font-size: 0.95rem;
        cursor: pointer;
        text-transform: uppercase;
        transition: all 0.2s;
        flex-shrink: 0;
    }
    .send-btn:hover:not(:disabled) {
        background: var(--crimson);
        border-color: var(--crimson);
        color: var(--white);
    }
    .send-btn:disabled { opacity: 0.5; cursor: not-allowed; }

    .tool-card {
        background: var(--white);
        border: 2px solid var(--fg-color);
        padding: 0.75rem;
        display: flex;
        align-items: center;
        gap: 0.85rem;
        cursor: pointer;
        transition: all 0.2s ease;
        flex-shrink: 0;
        user-select: none;
    }
    .tool-card:hover {
        transform: translate(-2px, -2px);
        box-shadow: 4px 4px 0 var(--fg-color);
    }
    .tool-icon {
        width: 38px;
        height: 38px;
        border: 2px solid var(--fg-color);
        display: flex;
        justify-content: center;
        align-items: center;
        background: var(--bg-color);
        color: var(--fg-color);
        flex-shrink: 0;
    }
    .tool-icon svg {
        width: 20px;
        height: 20px;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
    .tool-name { font-size: 0.95rem; font-weight: 900; }

    .archive-stack {
        position: relative;
        cursor: pointer;
        transition: transform 0.2s ease;
        min-height: 170px;
        flex-shrink: 0;
    }
    .archive-stack:hover { transform: translateY(-4px); }
    .archive-photo {
        position: absolute;
        width: 100%;
        min-height: 155px;
        background: var(--white);
        border: 2px solid var(--fg-color);
        padding: 8px;
        display: flex;
        flex-direction: column;
    }
    .photo-img {
        width: 100%;
        height: 95px;
        background: var(--fg-color);
        object-fit: cover;
        filter: sepia(25%) contrast(115%);
        border: 2px solid var(--fg-color);
    }
    .photo-caption {
        margin-top: 8px;
        font-weight: 900;
        font-size: 1.05rem;
        border-bottom: 2px solid var(--fg-color);
        padding-bottom: 2px;
        text-transform: uppercase;
    }
    .photo-sub { font-size: 0.75rem; margin-top: 4px; font-weight: bold; opacity: 0.8; }

    .bottom-actions {
        min-height: 70px;
        border-top: 2px solid var(--fg-color);
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: 0.75rem;
        padding: 0.65rem 1rem;
        z-index: 20;
        background: var(--bg-color);
        flex-shrink: 0;
    }
    .action-btn {
        background: var(--white);
        border: 2px solid var(--fg-color);
        color: var(--fg-color);
        font-size: 0.9rem;
        font-weight: 900;
        padding: 0.65rem 1.15rem;
        cursor: pointer;
        text-transform: uppercase;
        transition: all 0.18s;
        white-space: nowrap;
    }
    .action-btn:hover:not(:disabled) {
        background: var(--fg-color);
        color: var(--bg-color);
    }
    .action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-solve {
        background: var(--crimson);
        color: var(--white);
        padding: 0.72rem 1.6rem;
        border-color: var(--crimson);
    }
    .btn-solve:hover:not(:disabled) {
        background: var(--bg-color);
        color: var(--crimson);
        border-color: var(--crimson);
    }
    .typing-indicator { font-style: italic; opacity: 0.75; font-size: 0.95rem; }

    /* Modals & Overlays */
    .menu-overlay {
        position: fixed;
        inset: 0;
        background: rgba(20, 18, 16, 0.92);
        z-index: 100;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 1.25rem;
        overflow-y: auto;
    }
    .menu-card {
        background: var(--bg-color);
        border: 4px solid var(--white);
        outline: 2px solid var(--fg-color);
        outline-offset: -8px;
        max-width: 880px;
        width: 100%;
        padding: 2.25rem;
        color: var(--fg-color);
        position: relative;
        max-height: 92vh;
        overflow-y: auto;
    }
    .menu-card::-webkit-scrollbar { width: 7px; }
    .menu-card::-webkit-scrollbar-thumb { background: var(--fg-color); }
    .menu-title {
        font-family: 'Cinzel', 'Noto Serif SC', serif;
        font-size: clamp(1.6rem, 4vw, 2.35rem);
        text-align: center;
        font-weight: 900;
        border-bottom: 2px solid var(--fg-color);
        padding-bottom: 0.85rem;
        margin-bottom: 1.5rem;
        letter-spacing: 0.08em;
    }

    .main-btn {
        background: transparent;
        color: var(--fg-color);
        font-size: 1.05rem;
        font-weight: 900;
        padding: 0.95rem 1rem;
        border: 2px solid var(--fg-color);
        cursor: pointer;
        text-transform: uppercase;
        transition: all 0.18s;
        letter-spacing: 0.08em;
        width: 100%;
        text-align: center;
        margin-bottom: 0.85rem;
    }
    .main-btn:hover:not(:disabled) {
        background: var(--fg-color);
        color: var(--bg-color);
        transform: translateY(-1px);
        box-shadow: 4px 4px 0 var(--crimson);
    }
    .main-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
    }

    .settings-form { display: flex; flex-direction: column; gap: 1.15rem; }
    .form-row-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.85rem;
    }
    .form-group { display: flex; flex-direction: column; gap: 0.45rem; }
    .form-group label { font-weight: 900; font-size: 0.98rem; }
    .form-group input, .form-group select, .form-group textarea {
        padding: 0.72rem 0.8rem;
        border: 2px solid var(--fg-color);
        background: var(--white);
        color: var(--fg-color);
        font-family: var(--font-main);
        font-size: 0.98rem;
        outline: none;
        width: 100%;
    }
    .form-group input:focus, .form-group select:focus, .form-group textarea:focus {
        box-shadow: 3px 3px 0 var(--fg-color);
    }
    .helper-text { font-size: 0.82rem; opacity: 0.8; line-height: 1.4; }

    .loading-container {
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1.25rem;
        padding: 1.5rem 0;
    }
    .spinner {
        width: 44px;
        height: 44px;
        border: 4px solid var(--fg-color);
        border-top-color: var(--crimson);
        border-radius: 50%;
        animation: spin 1s linear infinite;
    }
    @keyframes spin { 100% { transform: rotate(360deg); } }

    .roles-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
        gap: 0.9rem;
    }
    .role-option {
        border: 2px solid var(--fg-color);
        padding: 0.85rem;
        cursor: pointer;
        transition: all 0.2s;
        background: var(--white);
        opacity: 0.85;
        display: flex;
        flex-direction: column;
    }
    .role-option:hover {
        opacity: 1;
        transform: translateY(-2px);
        box-shadow: 4px 4px 0 var(--fg-color);
    }
    .role-option.selected {
        background: var(--fg-color);
        color: var(--bg-color);
        opacity: 1;
        box-shadow: 5px 5px 0 var(--crimson);
    }
    .role-name {
        font-weight: 900;
        font-size: 1.05rem;
        margin-bottom: 0.35rem;
        border-bottom: 1px solid currentColor;
        padding-bottom: 0.25rem;
    }
    .role-desc { font-size: 0.83rem; line-height: 1.45; opacity: 0.92; }
    .role-portrait-preview {
        width: 100%;
        height: 155px;
        border: 1.5px solid currentColor;
        margin-bottom: 0.6rem;
        object-fit: cover;
        object-position: center top;
        filter: sepia(15%);
    }

    .clue-item {
        position: relative;
        margin-bottom: 0.7rem;
        font-size: 0.85rem;
        border: 2px solid var(--fg-color);
        border-left: 4px solid var(--crimson);
        background: var(--white);
        padding: 0.7rem 0.8rem;
        box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.08);
    }

    /* Floor Plan Blueprint Map */
    .map-wrapper {
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
        padding: 2.25rem 1.25rem 1.5rem;
        background-color: #eaddcd;
        background-image:
            linear-gradient(rgba(26, 26, 26, 0.09) 1px, transparent 1px),
            linear-gradient(90deg, rgba(26, 26, 26, 0.09) 1px, transparent 1px);
        background-size: 28px 28px;
        border: 3px solid var(--fg-color);
        max-height: 58vh;
        overflow-y: auto;
        position: relative;
    }
    .map-wrapper::after {
        content: 'N ↑';
        position: absolute;
        top: 0.5rem;
        right: 1rem;
        font-family: 'Cinzel', serif;
        font-size: 1.4rem;
        font-weight: 900;
        color: rgba(26, 26, 26, 0.35);
        pointer-events: none;
    }
    .map-zone-layer {
        border: 2.5px solid var(--fg-color);
        padding: 2.25rem 1rem 1rem;
        background: rgba(244, 240, 236, 0.88);
        box-shadow: 5px 5px 0 rgba(0, 0, 0, 0.09);
        position: relative;
    }
    .zone-label {
        position: absolute;
        top: -14px;
        left: 10px;
        background: var(--bg-color);
        border: 2px solid var(--fg-color);
        color: var(--fg-color);
        padding: 3px 14px;
        font-weight: 900;
        font-size: 0.92rem;
        box-shadow: 2px 2px 0 var(--fg-color);
    }
    .map-rooms-container {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 12px;
    }
    .map-node {
        border: 2.5px solid var(--fg-color);
        padding: 1.7rem 0.85rem 0.9rem;
        background: var(--bg-color);
        text-align: center;
        font-weight: 900;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        cursor: pointer;
        transition: all 0.18s ease;
        box-shadow: 3px 3px 0 var(--fg-color);
        position: relative;
    }
    .map-node:hover {
        transform: translate(-2px, -2px);
        box-shadow: 5px 5px 0 var(--crimson);
        border-color: var(--crimson);
    }
    .map-node.selected {
        background: var(--fg-color);
        color: var(--bg-color);
        box-shadow: 4px 4px 0 var(--crimson);
    }
    .grid-pos-tag {
        position: absolute;
        top: 5px;
        left: 7px;
        font-size: 0.72rem;
        opacity: 0.65;
        font-weight: 800;
    }

    .toast-banner {
        position: fixed;
        top: 18px;
        left: 50%;
        transform: translateX(-50%);
        background: var(--fg-color);
        color: var(--bg-color);
        border: 2px solid var(--crimson);
        padding: 10px 24px;
        border-radius: 4px;
        z-index: 9999;
        font-weight: 800;
        box-shadow: 0 6px 14px rgba(0, 0, 0, 0.35);
        max-width: 90vw;
        text-align: center;
    }

    /* Responsive Adaptations for Tablets, Split-Screen Previews & Mobile */
    @media (max-width: 1024px) {
        .mobile-tabs {
            display: flex;
        }
        .layout-grid {
            grid-template-columns: 1fr;
            padding: 0.75rem;
            gap: 0.75rem;
        }
        .col-left, .col-center, .col-right {
            display: none;
            width: 100%;
            height: 100%;
        }
        .col-left.mobile-visible,
        .col-center.mobile-visible,
        .col-right.mobile-visible {
            display: flex;
        }
        .menu-card {
            padding: 1.5rem 1.25rem;
        }
    }

    @media (max-width: 640px) {
        .form-row-grid {
            grid-template-columns: 1fr;
        }
        .input-area {
            flex-direction: column;
            gap: 0.55rem;
        }
        .mode-toggle {
            flex-direction: row;
            width: 100%;
        }
        .mode-btn {
            flex: 1;
            text-align: center;
        }
        .send-btn {
            padding: 0.75rem;
        }
        .msg-player {
            margin-left: 4%;
        }
        .bottom-actions {
            gap: 0.5rem;
            padding: 0.55rem;
        }
        .action-btn {
            font-size: 0.8rem;
            padding: 0.55rem 0.75rem;
            flex: 1 1 auto;
        }
        .btn-solve {
            padding: 0.6rem 0.9rem;
        }
    }
`;

// ==========================================
// 6. UI Components & Modals
// ==========================================
const MainMenu = ({ onNewGame, onLoadGame, onSettings, hasSave, language, setLanguage, onImport, onNotify }) => {
    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = JSON.parse(evt.target.result);
                if (!data?.scenarioData?.roles || !data?.playerRole) {
                    onNotify(loc('importInvalid', language));
                    return;
                }
                onImport(data);
                onNotify(loc('importSuccess', language));
            } catch (_) {
                onNotify(loc('importInvalid', language));
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    return (
        <div className="menu-overlay">
            <div className="menu-card" style={{ maxWidth: '580px' }}>
                <div className="menu-title">
                    {loc('title', language)}
                    <br />
                    <span style={{ fontSize: '1rem', color: 'var(--crimson)', letterSpacing: '0.12em' }}>
                        {loc('subtitle', language)}
                    </span>
                </div>
                <div>
                    <button className="main-btn" onClick={onNewGame}>{loc('newGame', language)}</button>
                    <button className="main-btn" onClick={onLoadGame} disabled={!hasSave}>
                        {hasSave ? loc('loadGame', language) : loc('noSave', language)}
                    </button>
                    <label className="main-btn" style={{ cursor: 'pointer', display: 'block' }}>
                        {loc('importSave', language)}
                        <input type="file" accept=".json" style={{ display: 'none' }} onChange={handleFileChange} />
                    </label>
                    <button className="main-btn" onClick={onSettings}>{loc('settings', language)}</button>

                    <div className="form-group" style={{ marginTop: '1rem', borderTop: '2px dashed var(--fg-color)', paddingTop: '1.2rem' }}>
                        <label style={{ textAlign: 'center', marginBottom: '0.35rem' }}>{loc('langLabel', language)}</label>
                        <select value={language} onChange={(e) => setLanguage(e.target.value)} style={{ textAlign: 'center', cursor: 'pointer' }}>
                            <option value="ESP">Español (ESP)</option>
                            <option value="ENG">English (ENG)</option>
                            <option value="CN">中文 (CN)</option>
                        </select>
                    </div>
                </div>
            </div>
        </div>
    );
};

const SetupMenu = ({ onStartGenerate, onBack, lang, apiProvider, apiModel, apiKey }) => {
    const defaultTheme = lang === 'ESP'
        ? 'Londres 1888, una mansión aislada por la nieve.'
        : lang === 'ENG'
            ? 'London 1888, an isolated snowy mansion.'
            : '1920年代上海滩公馆，暴风雨夜的密室疑案';

    const [theme, setTheme] = useState(defaultTheme);
    const [difficulty, setDifficulty] = useState('normal');
    const [npcCount, setNpcCount] = useState(4);
    const [isGeneratingTheme, setIsGeneratingTheme] = useState(false);

    const [era, setEra] = useState('任意 (Any)');
    const [genre, setGenre] = useState('任意 (Any)');
    const [style, setStyle] = useState('任意 (Any)');

    const handleRandomClick = async () => {
        setIsGeneratingTheme(true);
        try {
            const newTheme = await generateRandomThemeLLM(apiProvider, apiModel, apiKey, lang, era, genre, style);
            setTheme(newTheme);
        } catch (_) {
            setTheme(getRandomTheme(lang));
        } finally {
            setIsGeneratingTheme(false);
        }
    };

    const clampedCount = Math.min(8, Math.max(3, Number(npcCount) || 4));

    return (
        <div className="menu-overlay">
            <div className="menu-card" style={{ maxWidth: '720px' }}>
                <div className="menu-title">{loc('setupTitle', lang)}</div>
                <div className="settings-form">
                    <div className="form-row-grid">
                        <div className="form-group">
                            <label style={{ fontSize: '0.88rem' }}>{loc('lblEra', lang)}</label>
                            <select value={era} onChange={(e) => setEra(e.target.value)} disabled={isGeneratingTheme}>
                                <option value="任意 (Any)">{loc('optAny', lang)}</option>
                                <option value="古代 (Ancient)">{loc('optEraAncient', lang)}</option>
                                <option value="中世纪 (Medieval)">{loc('optEraMedieval', lang)}</option>
                                <option value="维多利亚 (Victorian)">{loc('optEraVictorian', lang)}</option>
                                <option value="民国/1920s (1920s/Republic)">{loc('optEraRepublic', lang)}</option>
                                <option value="八九十年代 (80s/90s)">{loc('optEraRetro', lang)}</option>
                                <option value="现代 (Modern)">{loc('optEraModern', lang)}</option>
                                <option value="未来 (Future)">{loc('optEraFuture', lang)}</option>
                                <option value="末日废土 (Post-Apocalyptic)">{loc('optEraApocalyptic', lang)}</option>
                            </select>
                        </div>
                        <div className="form-group">
                            <label style={{ fontSize: '0.88rem' }}>{loc('lblGenre', lang)}</label>
                            <select value={genre} onChange={(e) => setGenre(e.target.value)} disabled={isGeneratingTheme}>
                                <option value="任意 (Any)">{loc('optAny', lang)}</option>
                                <option value="悬疑 (Mystery)">{loc('optGenreSus', lang)}</option>
                                <option value="刑侦/硬核 (Detective)">{loc('optGenreDetective', lang)}</option>
                                <option value="惊悚 (Thriller)">{loc('optGenreThriller', lang)}</option>
                                <option value="恐怖 (Horror)">{loc('optGenreHorror', lang)}</option>
                                <option value="科幻 (Sci-Fi)">{loc('optGenreSciFi', lang)}</option>
                                <option value="奇幻/魔幻 (Fantasy)">{loc('optGenreFantasy', lang)}</option>
                                <option value="武侠/仙侠 (Wuxia)">{loc('optGenreWuxia', lang)}</option>
                                <option value="生存/大逃杀 (Survival)">{loc('optGenreSurvival', lang)}</option>
                                <option value="谍战/阵营 (Spy)">{loc('optGenreSpy', lang)}</option>
                                <option value="情感/沉浸 (Emotion/Romance)">{loc('optGenreEmotion', lang)}</option>
                                <option value="喜剧/欢乐 (Comedy)">{loc('optGenreComedy', lang)}</option>
                            </select>
                        </div>
                        <div className="form-group">
                            <label style={{ fontSize: '0.88rem' }}>{loc('lblStyle', lang)}</label>
                            <select value={style} onChange={(e) => setStyle(e.target.value)} disabled={isGeneratingTheme}>
                                <option value="任意 (Any)">{loc('optAny', lang)}</option>
                                <option value="写实/电影 (Realistic)">{loc('optStyleReal', lang)}</option>
                                <option value="二次元/动漫 (Anime)">{loc('optStyleAnime', lang)}</option>
                                <option value="水彩/油画 (Watercolor/Oil)">{loc('optStyleWatercolor', lang)}</option>
                                <option value="赛博朋克 (Cyberpunk)">{loc('optStyleCyber', lang)}</option>
                                <option value="蒸汽朋克 (Steampunk)">{loc('optStyleSteampunk', lang)}</option>
                                <option value="哥特/暗黑 (Gothic/Dark)">{loc('optStyleGothic', lang)}</option>
                                <option value="摩登/复古 (Modern/Retro)">{loc('optStyleRetro', lang)}</option>
                                <option value="黑白/黑色电影 (Noir)">{loc('optStyleNoir', lang)}</option>
                                <option value="唯美古风 (Ancient/Wuxia)">{loc('optStyleGuFeng', lang)}</option>
                                <option value="童话/绘本 (Fairy Tale)">{loc('optStyleFairyTale', lang)}</option>
                            </select>
                        </div>
                    </div>

                    <div className="form-group">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <label>{loc('themeLabel', lang)}</label>
                            <button
                                type="button"
                                onClick={handleRandomClick}
                                disabled={isGeneratingTheme}
                                style={{
                                    background: 'transparent',
                                    color: 'var(--fg-color)',
                                    border: '1.5px solid var(--fg-color)',
                                    padding: '0.25rem 0.65rem',
                                    fontSize: '0.82rem',
                                    cursor: isGeneratingTheme ? 'not-allowed' : 'pointer',
                                    fontWeight: 'bold'
                                }}
                            >
                                {isGeneratingTheme ? '...' : loc('btnRandomTheme', lang)}
                            </button>
                        </div>
                        <textarea
                            value={theme}
                            onChange={(e) => setTheme(e.target.value)}
                            rows={3}
                            placeholder={loc('themePlaceholder', lang)}
                            style={{ resize: 'vertical' }}
                            disabled={isGeneratingTheme}
                        />
                        <div className="helper-text">{loc('themeHint', lang)}</div>
                    </div>

                    <div className="form-group">
                        <label>{loc('npcLabel', lang)}</label>
                        <input
                            type="number"
                            min="3"
                            max="8"
                            value={npcCount}
                            onChange={(e) => setNpcCount(e.target.value)}
                        />
                        <div className="helper-text">{loc('npcHint', lang)}</div>
                    </div>

                    <div className="form-group">
                        <label>{loc('diffLabel', lang)}</label>
                        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                            <option value="easy">{loc('diffEasy', lang)}</option>
                            <option value="normal">{loc('diffNormal', lang)}</option>
                            <option value="hard">{loc('diffHard', lang)}</option>
                        </select>
                    </div>

                    <div style={{ display: 'flex', gap: '0.85rem', marginTop: '1rem' }}>
                        <button className="main-btn" style={{ flex: 1, marginBottom: 0 }} onClick={onBack}>
                            {loc('btnBack', lang)}
                        </button>
                        <button
                            className="main-btn"
                            style={{ flex: 2, background: 'var(--crimson)', color: 'var(--white)', borderColor: 'var(--crimson)', marginBottom: 0 }}
                            onClick={() => onStartGenerate(theme, difficulty, clampedCount, style, era, genre)}
                            disabled={isGeneratingTheme || !theme.trim()}
                        >
                            {loc('btnBuild', lang)}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const SettingsMenu = ({ apiProvider, setApiProvider, apiModel, setApiModel, apiKey, setApiKey, enableTTS, setEnableTTS, onBack, lang }) => {
    const initialList = MODEL_OPTIONS[apiProvider] || [];
    const [availableModels, setAvailableModels] = useState(initialList);
    const [isCustomMode, setIsCustomMode] = useState(!initialList.includes(apiModel));
    const [fetchStatus, setFetchStatus] = useState({ type: '', text: '' });
    const [isFetching, setIsFetching] = useState(false);
    const prevProviderRef = useRef(apiProvider);

    // Preserve user's saved model on mount; only reset when provider actually switches.
    useEffect(() => {
        if (prevProviderRef.current !== apiProvider) {
            prevProviderRef.current = apiProvider;
            const defaults = MODEL_OPTIONS[apiProvider] || [];
            setAvailableModels(defaults);
            setApiModel(defaults[0] || '');
            setIsCustomMode(defaults.length === 0);
            setFetchStatus({ type: '', text: '' });
        }
    }, [apiProvider, setApiModel]);

    const handleFetchModels = async () => {
        if (!apiKey && apiProvider !== 'Gemini') {
            setFetchStatus({ type: 'error', text: loc('apiReqKey', lang) });
            return;
        }
        setIsFetching(true);
        setFetchStatus({ type: 'info', text: loc('fetching', lang) });

        try {
            let fetched = [];
            if (apiProvider === 'OpenAI') {
                const res = await fetch('https://api.openai.com/v1/models', {
                    headers: { Authorization: `Bearer ${apiKey}` }
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                if (json.data) fetched = json.data.map((m) => m.id).filter((id) => id.includes('gpt') || id.includes('o1') || id.includes('o3'));
            } else if (apiProvider === 'Gemini') {
                const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                if (json.models) fetched = json.models.map((m) => m.name.replace('models/', ''));
            } else if (apiProvider === 'NVIDIA') {
                const res = await fetch('https://integrate.api.nvidia.com/v1/models', {
                    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                if (json.data) fetched = json.data.map((m) => m.id);
            } else if (apiProvider === 'Anthropic') {
                throw new Error('Anthropic_No_Endpoint');
            }

            if (fetched.length > 0) {
                setAvailableModels(fetched);
                setApiModel(fetched[0]);
                setIsCustomMode(false);
                setFetchStatus({ type: 'success', text: loc('fetchSuccess', lang) });
            } else {
                setFetchStatus({ type: 'error', text: loc('fetchEmpty', lang) });
            }
        } catch (e) {
            let errorMsg = loc('fetchError', lang);
            if (e.message === 'Anthropic_No_Endpoint') {
                errorMsg = loc('anthropicNoFetch', lang);
                setIsCustomMode(true);
            } else if (e.message.includes('Failed to fetch') || e.message.includes('NetworkError') || e.name === 'TypeError') {
                errorMsg = loc('corsError', lang);
                setIsCustomMode(true);
            } else {
                errorMsg = `${loc('fetchError', lang)} (${e.message})`;
            }
            setFetchStatus({ type: 'error', text: errorMsg });
        } finally {
            setIsFetching(false);
        }
    };

    return (
        <div className="menu-overlay">
            <div className="menu-card" style={{ maxWidth: '640px' }}>
                <div className="menu-title">{loc('settings', lang)}</div>
                <div className="settings-form">
                    <div className="form-group">
                        <label>{loc('apiProviderLabel', lang)}</label>
                        <select value={apiProvider} onChange={(e) => setApiProvider(e.target.value)}>
                            <option value="Gemini">Gemini</option>
                            <option value="OpenAI">OpenAI</option>
                            <option value="NVIDIA">NVIDIA</option>
                            <option value="Anthropic">Anthropic</option>
                        </select>
                    </div>

                    <div className="form-group">
                        <label>{loc('setApiLabel', lang)}</label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <input
                                type="password"
                                style={{ flex: '1 1 200px' }}
                                value={apiKey}
                                onChange={(e) => setApiKey(e.target.value)}
                                placeholder={loc('setApiPlaceholder', lang)}
                            />
                            <button
                                onClick={handleFetchModels}
                                disabled={isFetching}
                                style={{
                                    padding: '0.65rem 1rem',
                                    background: 'var(--white)',
                                    border: '2px solid var(--fg-color)',
                                    cursor: isFetching ? 'not-allowed' : 'pointer',
                                    fontWeight: 'bold'
                                }}
                            >
                                {isFetching ? '...' : loc('btnTestApi', lang)}
                            </button>
                        </div>
                        <div className="helper-text">{loc('setApiHint', lang)}</div>
                    </div>

                    {fetchStatus.text && (
                        <div
                            style={{
                                padding: '0.7rem 0.9rem',
                                background: fetchStatus.type === 'error' ? 'rgba(138,28,28,0.1)' : 'rgba(31,95,53,0.1)',
                                border: `2px solid ${fetchStatus.type === 'error' ? 'var(--crimson)' : 'var(--forest)'}`,
                                color: fetchStatus.type === 'error' ? 'var(--crimson)' : 'var(--forest)',
                                fontSize: '0.88rem',
                                fontWeight: 'bold'
                            }}
                        >
                            {fetchStatus.text}
                        </div>
                    )}

                    <div className="form-group">
                        <label>{loc('apiModelLabel', lang)}</label>
                        {!isCustomMode && availableModels.length > 0 ? (
                            <select
                                value={apiModel}
                                onChange={(e) => {
                                    if (e.target.value === '__custom__') {
                                        setIsCustomMode(true);
                                        setApiModel('');
                                    } else {
                                        setApiModel(e.target.value);
                                    }
                                }}
                            >
                                {availableModels.map((m) => <option key={m} value={m}>{m}</option>)}
                                <option value="__custom__">{loc('customModelOpt', lang)}</option>
                            </select>
                        ) : (
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <input
                                    type="text"
                                    style={{ flex: '1 1 200px' }}
                                    value={apiModel}
                                    onChange={(e) => setApiModel(e.target.value)}
                                    placeholder={loc('customModelHint', lang)}
                                />
                                {availableModels.length > 0 && (
                                    <button
                                        onClick={() => {
                                            setIsCustomMode(false);
                                            setApiModel(availableModels[0]);
                                        }}
                                        style={{
                                            padding: '0.65rem 1rem',
                                            background: 'var(--white)',
                                            border: '2px solid var(--fg-color)',
                                            cursor: 'pointer',
                                            fontWeight: 'bold',
                                            fontSize: '0.88rem'
                                        }}
                                    >
                                        {loc('btnBackToList', lang)}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="form-group" style={{ marginTop: '0.4rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={enableTTS}
                                onChange={(e) => setEnableTTS(e.target.checked)}
                                style={{ width: '18px', height: '18px' }}
                            />
                            {loc('enableTTSLabel', lang)}
                        </label>
                    </div>

                    <button
                        className="main-btn"
                        style={{ marginTop: '1.2rem', background: 'var(--fg-color)', color: 'var(--bg-color)', marginBottom: 0 }}
                        onClick={onBack}
                    >
                        {loc('btnSaveSet', lang)}
                    </button>
                </div>
            </div>
        </div>
    );
};

const LoadingScreen = ({ text }) => (
    <div className="menu-overlay" style={{ zIndex: 300 }}>
        <div className="menu-card" style={{ maxWidth: '520px' }}>
            <div className="loading-container">
                <div className="spinner"></div>
                <h2 style={{ fontWeight: 900, fontSize: '1.2rem', textAlign: 'center', lineHeight: 1.5 }}>{safeText(text)}</h2>
            </div>
        </div>
    </div>
);

const RoleSelectionScreen = ({ scenarioData, portraits, bgAudioUrl, enableTTS, onStart, lang, ttsKey }) => {
    const [selectedPlayer, setSelectedPlayer] = useState(null);

    return (
        <div className="menu-overlay">
            <div className="menu-card" style={{ maxWidth: '980px' }}>
                <div className="menu-title">{safeText(scenarioData?.caseName || loc('unknown', lang))}</div>
                <div
                    style={{
                        fontSize: '0.98rem',
                        lineHeight: '1.65',
                        background: 'var(--white)',
                        padding: '1.2rem',
                        border: '2px solid var(--fg-color)',
                        marginBottom: '1.5rem',
                        maxHeight: '34vh',
                        overflowY: 'auto'
                    }}
                    className="custom-scroll"
                >
                    <strong style={{ fontSize: '1.1rem', color: 'var(--crimson)' }}>{loc('bgTitle', lang)}</strong>
                    <div style={{ marginTop: '0.5rem', whiteSpace: 'pre-wrap' }}>{safeText(scenarioData?.background)}</div>
                    {enableTTS && (
                        <div style={{ marginTop: '12px' }}>
                            <VoicePlayer
                                text={safeText(scenarioData?.background)}
                                lang={lang}
                                apiKey={ttsKey}
                                isDark={false}
                                voiceName="Fenrir"
                                isSystem={true}
                                enabled={true}
                                autoPlay={false}
                                prefetchedUrl={bgAudioUrl}
                            />
                        </div>
                    )}
                </div>

                <div>
                    <div style={{ fontSize: '1.08rem', fontWeight: 900, marginBottom: '0.85rem' }}>{loc('step1', lang)}</div>
                    <div className="roles-grid">
                        {(scenarioData?.roles || []).map((role) => (
                            <div
                                key={`player-${role.id}`}
                                className={`role-option ${selectedPlayer?.id === role.id ? 'selected' : ''}`}
                                onClick={() => setSelectedPlayer(role)}
                            >
                                {portraits[role.id] ? (
                                    <img src={portraits[role.id]} alt={safeText(role.name)} className="role-portrait-preview" />
                                ) : (
                                    <div className="role-portrait-preview portrait-failed">{loc('imgFailed', lang)}</div>
                                )}
                                <div className="role-name">{safeText(role.name)}</div>
                                <div className="role-desc">{safeText(role.desc)}</div>
                            </div>
                        ))}
                    </div>
                </div>

                <button
                    className="main-btn"
                    disabled={!selectedPlayer}
                    onClick={() => onStart(selectedPlayer)}
                    style={{ width: '100%', marginTop: '1.5rem', marginBottom: 0, background: selectedPlayer ? 'var(--crimson)' : 'transparent', color: selectedPlayer ? 'var(--white)' : 'var(--fg-color)', borderColor: selectedPlayer ? 'var(--crimson)' : 'var(--fg-color)' }}
                >
                    {loc('btnEnter', lang)}
                </button>
            </div>
        </div>
    );
};

const ToolModal = ({
    toolType,
    scenarioData,
    portraits,
    sceneImage,
    playerRole,
    playerLocation,
    npcStates,
    inventory,
    clues,
    onClose,
    onMove,
    onSolveSubmit,
    onSaveLocal,
    onExportSave,
    onConfirmExit,
    lang
}) => {
    const [deductionText, setDeductionText] = useState('');
    const [isEvaluating, setIsEvaluating] = useState(false);

    useEffect(() => {
        if (!toolType) return;
        const onKey = (e) => {
            if (e.key === 'Escape' && !isEvaluating) onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [toolType, isEvaluating, onClose]);

    if (!toolType) return null;

    let content = null;
    if (toolType === 'map' || toolType === 'move') {
        const locations = scenarioData?.locations || [];
        const zones = {};
        locations.forEach((l) => {
            const z = l.zone || loc('unknownZone', lang);
            if (!zones[z]) zones[z] = [];
            zones[z].push(l);
        });

        const isMove = toolType === 'move';
        const getZoneWeight = (z) => {
            if (/顶|天台|屋顶|roof|attic|azotea/i.test(z)) return 100;
            if (/五|5|fifth|quinto/i.test(z)) return 5;
            if (/四|4|fourth|cuarto/i.test(z)) return 4;
            if (/三|3|third|tercer/i.test(z)) return 3;
            if (/二|2|second|segund/i.test(z)) return 2;
            if (/一|1|大堂|首层|first|ground|lobby|primer/i.test(z)) return 1;
            if (/地下|负|地窖|酒窖|basement|cellar|sótano/i.test(z)) return -1;
            return 0;
        };
        const sortedZones = Object.keys(zones).sort((a, b) => getZoneWeight(b) - getZoneWeight(a));

        content = (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
                <h3 style={{ fontSize: '1.65rem', marginBottom: '1.2rem', borderBottom: '3px solid var(--fg-color)', paddingBottom: '0.45rem', fontFamily: 'Cinzel, serif', fontWeight: 900 }}>
                    {isMove ? loc('mapTitle', lang) : loc('toolMap', lang)}
                </h3>

                <div className="map-wrapper custom-scroll">
                    {sortedZones.map((z) => (
                        <div key={z} className="map-zone-layer">
                            <div className="zone-label">{safeText(z)}</div>
                            <div className="map-rooms-container">
                                {zones[z].map((l, idx) => {
                                    const isCurrent = l.name === playerLocation;
                                    const hasCorpse = scenarioData?.corpse_location === l.name;
                                    const occupants = (scenarioData?.roles || [])
                                        .filter((r) => npcStates[r.id]?.location === l.name && !npcStates[r.id]?.isDead)
                                        .map((r) => (r.id === playerRole?.id ? loc('charsYou', lang) : safeText(r.name)))
                                        .join(', ');

                                    return (
                                        <div
                                            key={idx}
                                            className={`map-node ${isCurrent ? 'selected' : ''}`}
                                            onClick={() => {
                                                if (isMove && !isCurrent) {
                                                    onMove(l.name);
                                                    onClose();
                                                } else if (!isMove) {
                                                    onClose();
                                                }
                                            }}
                                        >
                                            <div className="grid-pos-tag">{safeText(l.grid_position)}</div>
                                            <span style={{ fontSize: '1.08rem', zIndex: 5 }}>
                                                {safeText(l.name)}
                                                {hasCorpse && <span style={{ marginLeft: '6px' }}>☠️</span>}
                                            </span>
                                            {occupants && (
                                                <span style={{ fontSize: '0.82rem', fontWeight: 'normal', marginTop: '0.55rem', zIndex: 5, color: isCurrent ? 'var(--bg-color)' : 'var(--crimson)' }}>
                                                    {occupants}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    } else if (toolType === 'characters') {
        content = (
            <div>
                <h3 style={{ fontSize: '1.65rem', marginBottom: '1.2rem', borderBottom: '2px solid var(--fg-color)', paddingBottom: '0.45rem' }}>{loc('charsTitle', lang)}</h3>
                <div className="custom-scroll" style={{ display: 'grid', gap: '1rem', maxHeight: '62vh', overflowY: 'auto', paddingRight: '6px' }}>
                    {(scenarioData?.roles || []).map((r) => {
                        const isDead = npcStates[r.id]?.isDead;
                        const charLoc = npcStates[r.id]?.location || loc('unknown', lang);
                        const charClues = (clues || []).filter((c) => c.related_npc_id === r.id);

                        return (
                            <div key={r.id} style={{ border: '2px solid var(--fg-color)', padding: '0.9rem', background: isDead ? '#d6cec2' : 'var(--white)', opacity: isDead ? 0.78 : 1 }}>
                                <div style={{ display: 'flex', gap: '0.9rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                                    {portraits[r.id] ? (
                                        <img src={portraits[r.id]} alt={safeText(r.name)} style={{ width: '76px', height: '76px', objectFit: 'cover', objectPosition: 'center top', border: '2px solid var(--fg-color)', flexShrink: 0 }} />
                                    ) : (
                                        <div style={{ width: '76px', height: '76px', background: '#d6cec2', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', border: '2px solid var(--fg-color)', flexShrink: 0 }}>
                                            {loc('imgFailed', lang)}
                                        </div>
                                    )}
                                    <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                                        <strong style={{ fontSize: '1.12rem', textDecoration: isDead ? 'line-through' : 'none' }}>
                                            {safeText(r.name)} {r.id === playerRole?.id ? loc('charsYou', lang) : ''} {isDead ? loc('charsDead', lang) : ''}
                                        </strong>
                                        <div style={{ fontSize: '0.88rem', marginTop: '0.2rem', fontWeight: 'bold', color: 'var(--crimson)' }}>
                                            {loc('charsLoc', lang)} {safeText(charLoc)}
                                        </div>
                                        <div style={{ marginTop: '0.45rem', lineHeight: '1.45', fontSize: '0.88rem' }}>{safeText(r.desc)}</div>
                                        {r.id !== playerRole?.id && r.public_relations && (
                                            <div style={{ marginTop: '0.35rem', fontSize: '0.83rem', fontStyle: 'italic', opacity: 0.9 }}>
                                                {loc('charsRels', lang)} {safeText(r.public_relations)}
                                            </div>
                                        )}

                                        {charClues.length > 0 && (
                                            <div style={{ marginTop: '0.7rem', paddingTop: '0.5rem', borderTop: '1px dashed var(--fg-color)' }}>
                                                <strong style={{ fontSize: '0.85rem', color: 'var(--crimson)' }}>{loc('cluesSub', lang)}</strong>
                                                <ul style={{ paddingLeft: '1.2rem', margin: '0.4rem 0 0', fontSize: '0.85rem' }}>
                                                    {charClues.map((c, idx) => (
                                                        <li key={idx} style={{ marginBottom: '5px' }}>
                                                            <span style={{ fontWeight: 900, color: 'var(--crimson)' }}>
                                                                {loc('clueLabel', lang).replace('{n}', String(idx + 1))}
                                                            </span>
                                                            {safeText(c.text)}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    } else if (toolType === 'inventory') {
        content = (
            <div>
                <h3 style={{ fontSize: '1.65rem', marginBottom: '1.2rem', borderBottom: '2px solid var(--fg-color)', paddingBottom: '0.45rem' }}>{loc('inventoryTitle', lang)}</h3>
                <div className="custom-scroll" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', maxHeight: '50vh', overflowY: 'auto', alignContent: 'flex-start' }}>
                    {(inventory || []).length > 0 ? inventory.map((item, i) => (
                        <div key={i} style={{ border: '2px solid var(--fg-color)', background: 'var(--white)', padding: '0.7rem 1rem', fontWeight: 'bold', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M4 10v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9" />
                                <path d="M10 2v2" /><path d="M14 2v2" />
                                <path d="M7.5 5.5A4.5 4.5 0 0 1 16.5 5.5" />
                                <path d="M9 14h6" />
                            </svg>
                            {safeText(item)}
                        </div>
                    )) : (
                        <div style={{ opacity: 0.65, fontSize: '1rem', padding: '0.5rem' }}>{loc('inventoryEmpty', lang)}</div>
                    )}
                </div>
            </div>
        );
    } else if (toolType === 'archive') {
        const timeline = scenarioData?.initial_timeline || [];
        content = (
            <div>
                <h3 style={{ fontSize: '1.65rem', marginBottom: '1.2rem', borderBottom: '2px solid var(--fg-color)', paddingBottom: '0.45rem' }}>{loc('archiveTitle', lang)}</h3>
                <div className="custom-scroll" style={{ background: 'var(--white)', padding: '1.25rem', border: '1.5px dashed var(--fg-color)', maxHeight: '62vh', overflowY: 'auto' }}>
                    {sceneImage && (
                        <img src={sceneImage} style={{ width: '100%', height: '220px', objectFit: 'cover', border: '2px solid var(--fg-color)', marginBottom: '1rem' }} alt="Crime Scene" />
                    )}
                    <p><strong>{loc('archiveCode', lang)}</strong> {safeText(scenarioData?.caseName)}</p>
                    {scenarioData?.corpse_location && (
                        <p style={{ marginTop: '0.4rem' }}><strong>{loc('archiveCorpse', lang)}</strong> {safeText(scenarioData.corpse_location)}</p>
                    )}
                    <p style={{ marginTop: '1.1rem', fontWeight: 'bold' }}>{loc('archiveDesc', lang)}</p>
                    <p style={{ marginTop: '0.4rem', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{safeText(scenarioData?.background)}</p>

                    {timeline.length > 0 && (
                        <div style={{ marginTop: '1.25rem', borderTop: '1.5px dashed var(--fg-color)', paddingTop: '1rem' }}>
                            <strong>{loc('archiveTimeline', lang)}</strong>
                            <ul style={{ marginTop: '0.6rem', paddingLeft: '1.2rem', lineHeight: 1.65 }}>
                                {timeline.map((evt, idx) => (
                                    <li key={idx}><strong>[{safeText(evt.time)}]</strong> {safeText(evt.event)}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>
        );
    } else if (toolType === 'solve') {
        content = (
            <div>
                <h3 style={{ fontSize: '1.65rem', marginBottom: '0.85rem', borderBottom: '2px solid var(--crimson)', paddingBottom: '0.45rem', color: 'var(--crimson)' }}>
                    {loc('solveTitle', lang)}
                </h3>
                <p style={{ marginBottom: '1rem', lineHeight: 1.55 }}>{loc('solveSub', lang)}</p>
                <textarea
                    style={{ width: '100%', height: '190px', padding: '0.9rem', border: '2px solid var(--fg-color)', background: 'var(--white)', fontSize: '1rem', fontFamily: 'var(--font-main)', outline: 'none', resize: 'vertical' }}
                    placeholder={loc('solveHint', lang)}
                    value={deductionText}
                    onChange={(e) => setDeductionText(e.target.value)}
                    disabled={isEvaluating}
                />
                <div style={{ marginTop: '1.5rem', display: 'flex', gap: '0.85rem' }}>
                    <button className="main-btn" style={{ flex: 1, marginBottom: 0 }} onClick={onClose} disabled={isEvaluating}>
                        {loc('btnCancel', lang)}
                    </button>
                    <button
                        className="main-btn"
                        style={{ flex: 2, background: 'var(--crimson)', color: 'var(--white)', borderColor: 'var(--crimson)', marginBottom: 0 }}
                        onClick={async () => {
                            setIsEvaluating(true);
                            await onSolveSubmit(deductionText);
                            setIsEvaluating(false);
                        }}
                        disabled={isEvaluating || !deductionText.trim()}
                    >
                        {isEvaluating ? loc('btnEvaluating', lang) : loc('btnSubmit', lang)}
                    </button>
                </div>
            </div>
        );
    } else if (toolType === 'save') {
        content = (
            <div>
                <h3 style={{ fontSize: '1.65rem', marginBottom: '1rem', borderBottom: '2px solid var(--fg-color)', paddingBottom: '0.45rem' }}>{loc('btnSaveMenu', lang)}</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginTop: '1.5rem' }}>
                    <button className="main-btn" style={{ marginBottom: 0 }} onClick={() => { onSaveLocal(); onClose(); }}>
                        {loc('btnSaveGame', lang)}
                    </button>
                    <button className="main-btn" style={{ background: 'var(--fg-color)', color: 'var(--bg-color)', marginBottom: 0 }} onClick={() => { onExportSave(); onClose(); }}>
                        {loc('exportSave', lang)}
                    </button>
                </div>
            </div>
        );
    } else if (toolType === 'exitConfirm') {
        content = (
            <div>
                <h3 style={{ fontSize: '1.5rem', marginBottom: '0.75rem', borderBottom: '2px solid var(--fg-color)', paddingBottom: '0.45rem' }}>{loc('exitTitle', lang)}</h3>
                <p style={{ lineHeight: 1.6, marginBottom: '1.5rem' }}>{loc('exitWarn', lang)}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <button className="main-btn" style={{ background: 'var(--fg-color)', color: 'var(--bg-color)', marginBottom: 0 }} onClick={async () => { await onSaveLocal(); onClose(); onConfirmExit(); }}>
                        {loc('btnSaveAndExit', lang)}
                    </button>
                    <button className="main-btn" style={{ borderColor: 'var(--crimson)', color: 'var(--crimson)', marginBottom: 0 }} onClick={() => { onClose(); onConfirmExit(); }}>
                        {loc('btnExitAnyway', lang)}
                    </button>
                    <button className="main-btn" style={{ marginBottom: 0 }} onClick={onClose}>
                        {loc('btnCancel', lang)}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="menu-overlay" style={{ zIndex: 200 }} onClick={!isEvaluating ? onClose : undefined}>
            <div className="menu-card" style={{ maxWidth: '820px', padding: '1.85rem' }} onClick={(e) => e.stopPropagation()}>
                <button
                    onClick={onClose}
                    disabled={isEvaluating}
                    aria-label="Close modal"
                    style={{ position: 'absolute', top: '0.85rem', right: '1rem', background: 'transparent', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: 'var(--fg-color)', zIndex: 50 }}
                >
                    ✖
                </button>
                {content}
            </div>
        </div>
    );
};

const SidebarLeft = ({ playerRole, playerLocation, scenarioData, portraits, lang, isMobileVisible }) => (
    <div className={`col-left ${isMobileVisible ? 'mobile-visible' : ''}`}>
        <div className="missing-notice">
            <div className="missing-title">
                {safeText(scenarioData?.caseName || loc('caseReport', lang))}
            </div>
        </div>

        <div className="bronze-frame player-status">
            <div className="status-title">{loc('playerStatus', lang)}</div>
            <div className="portrait-container">
                {portraits && playerRole && portraits[playerRole.id] ? (
                    <img className="portrait-img" src={portraits[playerRole.id]} alt={safeText(playerRole.name)} />
                ) : (
                    <div className="portrait-failed">{loc('imgFailed', lang)}</div>
                )}
            </div>
            <div className="stats-block">
                <div className="stat-row">
                    <span className="stat-label">{loc('yourRole', lang)}</span>
                    <span className="stat-value">{safeText(playerRole?.name || loc('unknown', lang))}</span>
                </div>
                <div className="stat-row">
                    <span className="stat-label">{loc('currLoc', lang)}</span>
                    <span style={{ fontSize: '0.98rem', color: 'var(--crimson)', fontWeight: 900 }}>
                        {playerLocation || loc('unknown', lang)}
                    </span>
                </div>
                {playerRole?.personal_background && (
                    <div style={{ borderTop: '2px solid var(--fg-color)', paddingTop: '0.7rem', marginTop: '0.4rem', marginBottom: '0.5rem' }}>
                        <span className="stat-label">{loc('personalBgTitle', lang)}</span>
                        <div style={{ fontSize: '0.85rem', lineHeight: '1.55', whiteSpace: 'pre-wrap' }}>
                            {safeText(playerRole.personal_background)}
                        </div>
                    </div>
                )}
                {playerRole?.secret_mission && (
                    <div style={{ borderTop: '1.5px dashed var(--fg-color)', paddingTop: '0.7rem', marginTop: '0.4rem', marginBottom: '0.5rem' }}>
                        <span className="stat-label" style={{ color: 'var(--crimson)' }}>{loc('secretTitle', lang)}</span>
                        <div style={{ fontSize: '0.85rem', lineHeight: '1.55', fontWeight: 'bold', whiteSpace: 'pre-wrap' }}>
                            {safeText(playerRole.secret_mission)}
                        </div>
                    </div>
                )}
            </div>
        </div>
    </div>
);

const SidebarRight = ({ onOpenTool, sceneImage, lang, clues, isMobileVisible }) => {
    const displayClues = (clues || []).filter((c) => !c.related_npc_id || c.related_npc_id === 'all');
    return (
        <div className={`col-right ${isMobileVisible ? 'mobile-visible' : ''}`}>
            <div className="tool-card" onClick={() => onOpenTool('characters')}>
                <div className="tool-icon">
                    <svg viewBox="0 0 24 24">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 20c0-4 4-7 8-7s8 3 8 7" />
                    </svg>
                </div>
                <div className="tool-name">{loc('toolChars', lang)}</div>
            </div>

            <div className="tool-card" onClick={() => onOpenTool('move')}>
                <div className="tool-icon">
                    <svg viewBox="0 0 24 24">
                        <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                        <line x1="9" y1="3" x2="9" y2="18" />
                        <line x1="15" y1="6" x2="15" y2="21" />
                    </svg>
                </div>
                <div className="tool-name">{loc('toolMap', lang)}</div>
            </div>

            <div className="tool-card" onClick={() => onOpenTool('inventory')}>
                <div className="tool-icon">
                    <svg viewBox="0 0 24 24">
                        <path d="M4 10v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9" />
                        <path d="M10 2v2" />
                        <path d="M14 2v2" />
                        <path d="M7.5 5.5A4.5 4.5 0 0 1 16.5 5.5" />
                        <path d="M9 14h6" />
                    </svg>
                </div>
                <div className="tool-name">{loc('toolInventory', lang)}</div>
            </div>

            <div className="archive-stack" onClick={() => onOpenTool('archive')} style={{ marginTop: '0.5rem' }}>
                {sceneImage && (
                    <div className="archive-photo" style={{ zIndex: 1, transform: 'rotate(3deg)', top: '8px' }}>
                        <img className="photo-img" src={sceneImage} alt="Archive background" />
                    </div>
                )}
                <div className="archive-photo" style={{ zIndex: 3, transform: 'rotate(-1deg)' }}>
                    {sceneImage ? (
                        <img className="photo-img" src={sceneImage} alt="Scene preview" />
                    ) : (
                        <div style={{ width: '100%', height: '95px', background: 'var(--fg-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--bg-color)', fontSize: '1.8rem' }}>?</div>
                    )}
                    <div className="photo-caption">{loc('toolArchive', lang)}</div>
                    <div className="photo-sub">{loc('clickToView', lang)}</div>
                </div>
            </div>

            <div style={{ marginTop: '0.5rem', borderTop: '2px dashed var(--fg-color)', paddingTop: '0.75rem', flex: 1, display: 'flex', flexDirection: 'column', minHeight: '160px' }}>
                <div style={{ fontSize: '1rem', fontWeight: 900, marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M2 12h4l3-9 5 18 3-9h5" />
                    </svg>
                    {loc('reasoning', lang)}
                </div>
                <div style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }} className="custom-scroll">
                    {displayClues.length > 0 ? [...displayClues].reverse().map((c, i) => (
                        <div key={i} className="clue-item">
                            <div style={{ fontSize: '0.72rem', color: 'var(--bronze-mid)', marginBottom: '4px', fontWeight: 'bold' }}>
                                [{safeText(c.time)}]
                            </div>
                            <div style={{ fontSize: '0.86rem', lineHeight: 1.5 }}>{safeText(c.text)}</div>
                        </div>
                    )) : (
                        <div style={{ fontSize: '0.86rem', opacity: 0.65, fontStyle: 'italic', padding: '0.75rem', border: '1px dashed var(--fg-color)' }}>
                            {loc('noClues', lang)}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

// ==========================================
// 7. Root Application Component
// ==========================================
export default function App() {
    const [gameState, setGameState] = useState('mainMenu');
    const [mobileTab, setMobileTab] = useState('chat'); // 'profile' | 'chat' | 'tools'

    const [apiProvider, setApiProvider] = useState('Gemini');
    const [apiModel, setApiModel] = useState(DEFAULT_GEMINI_MODEL);
    const [apiKey, setApiKey] = useState('');
    const [enableTTS, setEnableTTS] = useState(false);

    const [hasSave, setHasSave] = useState(false);
    const [gameDifficulty, setGameDifficulty] = useState('normal');
    const [gameLanguage, setGameLanguage] = useState('CN');
    const [gameTheme, setGameTheme] = useState('');
    const [activeModal, setActiveModal] = useState(null);
    const [loadingPhase, setLoadingPhase] = useState('');

    const [scenarioData, setScenarioData] = useState(null);
    const [portraits, setPortraits] = useState({});
    const [sceneImage, setSceneImage] = useState(null);
    const [bgAudioUrl, setBgAudioUrl] = useState(null);

    const [playerRole, setPlayerRole] = useState(null);
    const [playerLocation, setPlayerLocation] = useState('');
    const [npcStates, setNpcStates] = useState({});
    const [clues, setClues] = useState([]);
    const [inventory, setInventory] = useState([]);
    const [searchCounts, setSearchCounts] = useState({});
    const [interactionMode, setInteractionMode] = useState('dialogue');

    const [chatHistory, setChatHistory] = useState([]);
    const [inputValue, setInputValue] = useState('');

    const [isTyping, setIsTyping] = useState(false);
    const [typingState, setTypingState] = useState('');
    const [isFlashing, setIsFlashing] = useState(false);
    const [toastMsg, setToastMsg] = useState(null);

    const scrollRef = useRef(null);
    const toastTimerRef = useRef(null);
    const ttsKey = apiProvider === 'Gemini' ? apiKey : '';

    useEffect(() => {
        loadFromDB(SAVE_KEY)
            .then((saved) => { if (saved) setHasSave(true); })
            .catch(() => setHasSave(false));
    }, []);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [chatHistory, isTyping, typingState]);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        };
    }, []);

    const showToast = useCallback((msg) => {
        setToastMsg(msg);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToastMsg(null), 3200);
    }, []);

    const resolveNpcId = (rawId, scenario = scenarioData) => {
        if (!rawId || !scenario?.roles) return null;
        const clean = String(rawId).trim();
        const exact = scenario.roles.find((r) => r.id === clean || r.name === clean);
        if (exact) return exact.id;
        const fuzzy = scenario.roles.find(
            (r) => r.name.includes(clean) || clean.includes(r.name) || r.id.toLowerCase() === clean.toLowerCase()
        );
        return fuzzy ? fuzzy.id : null;
    };

    const resolveLocationName = (rawLoc, scenario = scenarioData) => {
        if (!rawLoc || !scenario?.locations?.length) return null;
        const clean = String(rawLoc).trim();
        const exact = scenario.locations.find((l) => l.name === clean);
        if (exact) return exact.name;
        const fuzzy = scenario.locations.find((l) => l.name.includes(clean) || clean.includes(l.name));
        return fuzzy ? fuzzy.name : null;
    };

    const targetNpc = (scenarioData?.roles || []).find(
        (r) => r.id !== playerRole?.id && npcStates?.[r.id]?.location === playerLocation && !npcStates?.[r.id]?.isDead
    );
    const currentSus = targetNpc && npcStates[targetNpc.id] ? npcStates[targetNpc.id].suspicion : 0;

    useEffect(() => {
        if (currentSus > 0 && gameState === 'playing') {
            setIsFlashing(true);
            const timer = setTimeout(() => setIsFlashing(false), 750);
            return () => clearTimeout(timer);
        }
    }, [currentSus, gameState]);

    const handleStartGenerate = async (theme, difficulty, count, artStyle = '写实', era = '', genre = '') => {
        setGameDifficulty(difficulty);
        setGameTheme(theme);
        setGameState('generating');

        try {
            setLoadingPhase(loc('genWorld', gameLanguage));
            const constraints = [era, genre].filter((v) => v && !v.includes('任意')).join('；');
            const scenarioTheme = constraints ? `${theme}\n【硬性设定】时代/类型必须符合：${constraints}。人物姓名、地点、服饰与建筑必须与该时代和地区一致。` : theme;
            const newScenario = await generateLARPScenario(apiProvider, apiModel, apiKey, scenarioTheme, gameLanguage, count);

            // Normalize model output: duplicate role ids would overwrite portraits/state,
            // and a role location outside the map would strand the character off-map.
            const validLocNames = (newScenario.locations || []).map((l) => l.name).filter(Boolean);
            const seenIds = new Set();
            (newScenario.roles || []).forEach((r, idx) => {
                let rid = safeText(r.id).trim() || `role_${idx + 1}`;
                while (seenIds.has(rid)) rid = `${rid}_${idx + 1}`;
                seenIds.add(rid);
                r.id = rid;
                if (validLocNames.length && !validLocNames.includes(r.location)) {
                    r.location = validLocNames[idx % validLocNames.length];
                }
            });
            if (validLocNames.length && !validLocNames.includes(newScenario.corpse_location)) {
                newScenario.corpse_location = validLocNames[0];
            }

            let mIdx = 0;
            let fIdx = 0;
            (newScenario.roles || []).forEach((r) => {
                const isFemale = r.gender && /女|female|woman|femenin|mujer|^f$/i.test(r.gender);
                if (isFemale) {
                    r.voiceName = FEMALE_VOICES[fIdx % FEMALE_VOICES.length];
                    fIdx++;
                } else {
                    r.voiceName = MALE_VOICES[mIdx % MALE_VOICES.length];
                    mIdx++;
                }
            });
            setScenarioData(newScenario);

            const imgKey = apiProvider === 'Gemini' ? apiKey : '';
            setLoadingPhase(loc('genScene', gameLanguage));

            const visualBible = safeText(newScenario.visual_bible).trim();
            const styleText = !artStyle || artStyle.includes('任意')
                ? 'cinematic concept art consistent with the world visual rules'
                : artStyle;
            const sPrompt = `Atmospheric establishing concept art of ${newScenario.scene_visual_prompt}. World visual rules (country, era, architecture, clothing culture): ${visualBible}. Style: ${styleText}, moody cinematic lighting, masterpiece. STRICTLY NO WORDS, NO TEXT, NO PEOPLE.`;
            const safeSPrompt = `Moody establishing shot of a mysterious location. World visual rules: ${visualBible}. Style: ${styleText}, concept art. STRICTLY NO TEXT, NO PEOPLE.`;
            const scenePromise = generateImageWithRetry(sPrompt, safeSPrompt, imgKey, '16:9', createSceneFallbackUrl(), visualBible);

            const newPortraits = {};
            const roles = newScenario.roles || [];

            // Render portraits in controlled batches of 2 to balance speed and API throttling
            for (let i = 0; i < roles.length; i += 2) {
                const batch = roles.slice(i, i + 2);
                setLoadingPhase(
                    loc('genPortrait', gameLanguage).replace('{name}', batch.map((r) => safeText(r.name)).join(' & '))
                );
                await Promise.all(
                    batch.map(async (role) => {
                        const isFemale = role.gender && /女|female|woman|femenin|mujer|^f$/i.test(role.gender);
                        const engGender = isFemale ? 'woman' : 'man';
                        // Identity anchor first AND last: burying ethnicity/age mid-prompt
                        // (or omitting it) makes the image model default to Western faces.
                        const anchor = safeText(role.appearance_anchor).trim()
                            || safeText(role.visual_prompt).trim()
                            || `${engGender} from this setting: ${theme}`;
                        const pPrompt = `Highly detailed portrait concept art of ${anchor}. Setting: ${theme}. World visual rules: ${visualBible}. Details: ${role.visual_prompt}. Style: ${styleText}, expressive distinct facial features, cinematic lighting, masterpiece. The person's ethnicity, age, hair and clothing must match exactly: ${anchor}. NO TEXT, NO WATERMARKS, NO WEAPONS.`;
                        const safePPrompt = `Portrait illustration of ${anchor}. World visual rules: ${visualBible}. Style: ${styleText}, details: ${role.visual_prompt}. Peaceful expression, cinematic lighting. Ethnicity, age and clothing must match: ${anchor}. NO TEXT.`;
                        newPortraits[role.id] = await generateImageWithRetry(
                            pPrompt,
                            safePPrompt,
                            imgKey,
                            '3:4',
                            createSilhouetteUrl(role.name),
                            anchor
                        );
                    })
                );
            }

            let bgVoicePromise = Promise.resolve(null);
            if (enableTTS) {
                setLoadingPhase(loc('genVoice', gameLanguage));
                bgVoicePromise = fetchTTSAudioUrl(newScenario.background, gameLanguage, ttsKey, 'Fenrir', true).catch(() => null);
            }

            const [sceneImgResult, bgAudioResult] = await Promise.all([scenePromise, bgVoicePromise]);

            setSceneImage(sceneImgResult);
            setPortraits(newPortraits);
            setBgAudioUrl(bgAudioResult);
            setGameState('roleSelection');
        } catch (error) {
            showToast(loc('genInterrupted', gameLanguage).replace('{msg}', error.message));
            setGameState('setup');
        }
    };

    const handleStartPlaying = async (player) => {
        setPlayerRole(player);
        setPlayerLocation(player.location);

        const initialStates = {};
        (scenarioData.roles || []).forEach((r) => {
            initialStates[r.id] = { suspicion: 35, isDead: false, location: r.location };
        });
        setNpcStates(initialStates);

        const initialClues = (scenarioData.initial_timeline || []).map((evt) => ({
            time: evt.time,
            text: evt.event,
            related_npc_id: 'all'
        }));
        setClues(initialClues);
        setSearchCounts({});
        setInventory([]);
        setMobileTab('chat');

        setGameState('generating');
        if (enableTTS) setLoadingPhase(loc('genVoice', gameLanguage));

        const presentNpcs = (scenarioData.roles || []).filter((r) => r.id !== player.id && r.location === player.location);
        const npcNames = presentNpcs.length > 0 ? presentNpcs.map((n) => n.name).join(', ') : loc('roomEmpty', gameLanguage);
        const sysMsg = loc('arrivedAt', gameLanguage).replace('{loc}', player.location).replace('{npcs}', npcNames);

        let sysAudioUrl = null;
        if (enableTTS) {
            sysAudioUrl = await fetchTTSAudioUrl(sysMsg, gameLanguage, ttsKey, 'Fenrir', true);
        }

        setChatHistory([{
            type: 'gm',
            tag: 'GM',
            texts: [`${loc('archiveCode', gameLanguage)}${scenarioData.caseName}`, sysMsg],
            audioUrl: sysAudioUrl,
            voiceText: sysMsg,
            voiceName: 'Fenrir',
            isSystemVoice: true,
            highlight: loc('inputPlaceholderAct', gameLanguage)
        }]);
        setGameState('playing');
    };

    const handleMove = async (newLocName) => {
        if (newLocName === playerLocation || isTyping) return;
        setPlayerLocation(newLocName);
        setMobileTab('chat');

        setNpcStates((prev) => ({
            ...prev,
            [playerRole.id]: { ...prev[playerRole.id], location: newLocName }
        }));

        setIsTyping(true);
        setTypingState('tts');

        const presentNpcs = (scenarioData.roles || []).filter(
            (r) => r.id !== playerRole.id && npcStates?.[r.id]?.location === newLocName && !npcStates?.[r.id]?.isDead
        );
        const npcNames = presentNpcs.length > 0 ? presentNpcs.map((n) => n.name).join(', ') : loc('roomEmpty', gameLanguage);
        const text = loc('arrivedAt', gameLanguage).replace('{loc}', newLocName).replace('{npcs}', npcNames);

        let audioUrl = null;
        if (enableTTS) audioUrl = await fetchTTSAudioUrl(text, gameLanguage, ttsKey, 'Fenrir', true);

        setChatHistory((prev) => [
            ...prev,
            { type: 'gm', tag: 'GM', texts: [text], showSuspicion: false, audioUrl, voiceText: text, voiceName: 'Fenrir', isSystemVoice: true }
        ]);
        setIsTyping(false);
        setTypingState('');
    };

    const handleSearch = async () => {
        if (isTyping) return;
        setMobileTab('chat');
        const currentCount = searchCounts[playerLocation] || 0;

        if (currentCount >= 1) {
            setIsTyping(true);
            setTypingState('tts');
            const warnText = loc('searchDuplicate', gameLanguage);
            let audioUrl = null;
            if (enableTTS) audioUrl = await fetchTTSAudioUrl(warnText, gameLanguage, ttsKey, 'Fenrir', true);
            setChatHistory((prev) => [
                ...prev,
                { type: 'gm', tag: 'GM', texts: [warnText], showSuspicion: false, audioUrl, voiceText: warnText, voiceName: 'Fenrir', isSystemVoice: true }
            ]);
            setIsTyping(false);
            setTypingState('');
            return;
        }

        setIsTyping(true);
        setTypingState('llm');
        try {
            const res = await searchLocation(scenarioData, playerLocation, playerRole, apiProvider, apiModel, apiKey, gameLanguage);

            setTypingState('tts');
            const prefixText = loc('searchPrefix', gameLanguage).replace('{loc}', playerLocation);
            const fullText = `${prefixText} ${res.description}`;
            let audioUrl = null;
            if (enableTTS) audioUrl = await fetchTTSAudioUrl(fullText, gameLanguage, ttsKey, 'Fenrir', true);

            setChatHistory((prev) => [
                ...prev,
                { type: 'gm', tag: 'GM', texts: [prefixText, res.description], showSuspicion: false, audioUrl, voiceText: fullText, voiceName: 'Fenrir', isSystemVoice: true }
            ]);

            if (res.key_clue && res.key_clue.trim().length > 0) {
                const targetNpcId = res.related_npc_id && res.related_npc_id !== 'all' ? resolveNpcId(res.related_npc_id) : 'all';
                setClues((prev) => [
                    ...(prev || []),
                    { time: new Date().toLocaleTimeString(), text: res.key_clue, related_npc_id: targetNpcId || 'all' }
                ]);
            }
            if (res.item_found && res.item_found.trim().length > 0) {
                setInventory((prev) => (prev.includes(res.item_found) ? prev : [...prev, res.item_found]));
            }
            setSearchCounts((prev) => ({ ...prev, [playerLocation]: currentCount + 1 }));
        } catch (e) {
            setChatHistory((prev) => [
                ...prev,
                { type: 'gm', tag: 'System Error', texts: [loc('searchError', gameLanguage).replace('{msg}', e.message)], highlight: loc('btnBack', gameLanguage), showSuspicion: false }
            ]);
        } finally {
            setIsTyping(false);
            setTypingState('');
        }
    };

    const handleSolveSubmit = async (deductionText) => {
        setGameState('evaluating');
        try {
            const result = await evaluateSolution(scenarioData, deductionText, npcStates, playerRole, apiProvider, apiModel, apiKey, gameLanguage);
            setActiveModal(null);
            setMobileTab('chat');

            let hlTxt = result.success ? loc('outcomeSuccess', gameLanguage) : loc('outcomeFail', gameLanguage);
            if (!result.npc_reactions || result.npc_reactions.trim().length === 0) {
                hlTxt = loc('outcomeAllDead', gameLanguage) + hlTxt;
            }

            let audioUrl = null;
            if (enableTTS) audioUrl = await fetchTTSAudioUrl(result.ending_story, gameLanguage, ttsKey, 'Fenrir', true);

            setChatHistory((prev) => [
                ...prev,
                {
                    type: 'gm',
                    tag: 'JUDGE',
                    texts: result.npc_reactions ? [result.npc_reactions, '──────────', result.ending_story] : [result.ending_story],
                    highlight: hlTxt,
                    showSuspicion: false,
                    audioUrl,
                    voiceText: result.ending_story,
                    voiceName: 'Fenrir',
                    isSystemVoice: true
                }
            ]);
        } catch (error) {
            showToast(loc('evalError', gameLanguage).replace('{msg}', error.message));
        } finally {
            setGameState('playing');
        }
    };

    const buildSavePayload = () => ({
        scenarioData,
        playerRole,
        playerLocation,
        npcStates,
        clues,
        inventory,
        searchCounts,
        chatHistory: chatHistory.map((msg) => ({ ...msg, audioUrl: null })),
        gameDifficulty,
        gameLanguage,
        gameTheme,
        portraits,
        sceneImage,
        bgAudioUrl: null,
        apiProvider,
        apiModel,
        enableTTS
    });

    const handleSaveGame = async () => {
        const ok = await saveToDB(SAVE_KEY, buildSavePayload());
        setHasSave(true);
        showToast(ok ? loc('saveSuccess', gameLanguage) : loc('saveFailed', gameLanguage));
    };

    const handleExportSave = () => {
        const payload = buildSavePayload();
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `LARP_Save_${safeText(scenarioData?.caseName || 'Case').replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const handleLoadGame = async (externalData = null) => {
        const data = externalData || (await loadFromDB(SAVE_KEY));
        if (data?.scenarioData && data?.playerRole) {
            setScenarioData(data.scenarioData);
            setPlayerRole(data.playerRole);
            setPlayerLocation(data.playerLocation || data.playerRole.location);
            setNpcStates(data.npcStates || {});
            setClues(data.clues || []);
            setInventory(data.inventory || []);
            setSearchCounts(data.searchCounts || {});
            setChatHistory(data.chatHistory || []);
            setGameDifficulty(data.gameDifficulty || 'normal');
            setGameLanguage(data.gameLanguage || 'CN');
            setGameTheme(data.gameTheme || '');
            setPortraits(data.portraits || {});
            setSceneImage(data.sceneImage || null);
            setBgAudioUrl(null);
            setApiProvider(data.apiProvider || 'Gemini');
            setApiModel(data.apiModel || DEFAULT_GEMINI_MODEL);
            if (data.enableTTS !== undefined) setEnableTTS(data.enableTTS);
            setMobileTab('chat');
            setGameState('playing');
        }
    };

    const handleSend = async () => {
        if (!inputValue.trim() || isTyping) return;
        const playerText = inputValue.trim();
        setInputValue('');

        const actTag = interactionMode === 'action'
            ? (gameLanguage === 'ESP' ? '[Acción]' : gameLanguage === 'ENG' ? '[Action]' : '[动作]')
            : '';
        const newPlayerMsg = {
            type: 'player',
            tag: safeText(playerRole.name),
            texts: [`${actTag ? actTag + ' ' : ''}${playerText}`],
            showSuspicion: false
        };
        setChatHistory((prev) => [...prev, newPlayerMsg]);
        setIsTyping(true);
        setTypingState('llm');

        try {
            const currentHistory = [...chatHistory, newPlayerMsg];
            const result = await interactWithNPC(
                playerText,
                interactionMode,
                npcStates,
                playerLocation,
                currentHistory,
                playerRole,
                scenarioData,
                apiProvider,
                apiModel,
                apiKey,
                gameDifficulty,
                gameLanguage,
                clues,
                inventory
            );

            if (result.isError) {
                setInputValue(playerText);
                setChatHistory((prev) => [
                    ...prev,
                    {
                        type: 'gm',
                        tag: 'System Error',
                        texts: [loc('commError', gameLanguage).replace('{msg}', result.msg)],
                        showSuspicion: false
                    }
                ]);
                return;
            }

            const newState = { ...npcStates };
            const deltaByNpc = {};
            let newPlayerLoc = playerLocation;

            (result.suspicion_changes || []).forEach((sc) => {
                const trueId = resolveNpcId(sc.npc_id);
                if (trueId && newState[trueId]) {
                    const prevVal = newState[trueId].suspicion;
                    const nextVal = Math.min(100, Math.max(0, prevVal + sc.change));
                    newState[trueId] = { ...newState[trueId], suspicion: nextVal };
                    deltaByNpc[trueId] = (deltaByNpc[trueId] || 0) + (nextVal - prevVal);
                }
            });

            (result.dead_npcs || []).forEach((id) => {
                const trueId = resolveNpcId(id);
                if (trueId && newState[trueId]) {
                    newState[trueId] = { ...newState[trueId], isDead: true };
                }
            });

            (result.npc_movements || []).forEach((mv) => {
                const trueId = resolveNpcId(mv.npc_id);
                const validLoc = resolveLocationName(mv.new_location);
                if (trueId && validLoc && newState[trueId]) {
                    newState[trueId] = { ...newState[trueId], location: validLoc };
                }
            });

            if (result.player_new_location && result.player_new_location.trim() !== '') {
                const validPlayerLoc = resolveLocationName(result.player_new_location);
                if (validPlayerLoc) newPlayerLoc = validPlayerLoc;
            }

            if (newPlayerLoc !== playerLocation) {
                setPlayerLocation(newPlayerLoc);
                newState[playerRole.id] = { ...newState[playerRole.id], location: newPlayerLoc };
            }
            setNpcStates(newState);

            if (result.discovered_clues?.length) {
                const newClues = result.discovered_clues.map((c) => ({
                    time: new Date().toLocaleTimeString(),
                    text: c.text,
                    related_npc_id: c.related_npc_id && c.related_npc_id !== 'all' ? resolveNpcId(c.related_npc_id) || 'all' : 'all'
                }));
                setClues((prev) => [...(prev || []), ...newClues]);
            }

            let newInventory = [...(inventory || [])];
            if (result.items_gained?.length) {
                result.items_gained.forEach((it) => {
                    if (it && !newInventory.includes(it)) newInventory.push(it);
                });
            }
            if (result.items_lost?.length) {
                newInventory = newInventory.filter((item) => !result.items_lost.includes(item));
            }
            setInventory(newInventory);

            const mergedSpeeches = [];
            (result.speeches || []).forEach((sp) => {
                const trueId = resolveNpcId(sp.npc_id);
                if (!trueId) return;
                const existing = mergedSpeeches.find((x) => x.npc_id === trueId);
                if (existing) {
                    if (sp.text) existing.text += ' ' + sp.text;
                    if (sp.action_desc) existing.action_desc += ' ' + sp.action_desc;
                } else {
                    mergedSpeeches.push({ ...sp, npc_id: trueId, text: sp.text || '', action_desc: sp.action_desc || '' });
                }
            });

            setTypingState('tts');
            let narrationUrl = null;
            const speechMap = {};
            const deadUrls = {};

            if (enableTTS) {
                const jobs = [];
                if (result.system_narration?.trim()) {
                    jobs.push(
                        fetchTTSAudioUrl(result.system_narration, gameLanguage, ttsKey, 'Fenrir', true).then((u) => { narrationUrl = u; })
                    );
                }
                mergedSpeeches.forEach((sp) => {
                    const speaker = (scenarioData?.roles || []).find((r) => r.id === sp.npc_id);
                    if (speaker && sp.text) {
                        jobs.push(
                            fetchTTSAudioUrl(sp.text, gameLanguage, ttsKey, speaker.voiceName || 'Charon', false).then((u) => { speechMap[sp.npc_id] = u; })
                        );
                    }
                });
                (result.dead_npcs || []).forEach((id) => {
                    const trueId = resolveNpcId(id);
                    const deadNpc = (scenarioData?.roles || []).find((r) => r.id === trueId);
                    if (deadNpc) {
                        const killMsg = `${deadNpc.name} ${loc('charsDead', gameLanguage)}`;
                        jobs.push(
                            fetchTTSAudioUrl(killMsg, gameLanguage, ttsKey, 'Fenrir', true).then((u) => { deadUrls[trueId] = u; })
                        );
                    }
                });
                await Promise.all(jobs);
            }

            const newHistoryItems = [];
            if (result.system_narration?.trim()) {
                newHistoryItems.push({
                    type: 'gm',
                    tag: 'GM',
                    texts: [result.system_narration],
                    showSuspicion: false,
                    audioUrl: narrationUrl,
                    voiceText: result.system_narration,
                    voiceName: 'Fenrir',
                    isSystemVoice: true
                });
            }

            mergedSpeeches.forEach((sp) => {
                const speaker = (scenarioData?.roles || []).find((r) => r.id === sp.npc_id);
                if (speaker && (sp.text || sp.action_desc)) {
                    newHistoryItems.push({
                        type: 'npc',
                        tag: speaker.name,
                        npcId: speaker.id,
                        actionDesc: sp.action_desc,
                        texts: sp.text ? [sp.text] : [],
                        showSuspicion: true,
                        suspicionVal: newState[speaker.id]?.suspicion ?? 0,
                        suspicionDelta: deltaByNpc[speaker.id] || 0,
                        audioUrl: speechMap[speaker.id],
                        voiceText: sp.text,
                        voiceName: speaker.voiceName || 'Charon',
                        isSystemVoice: false
                    });
                }
            });

            (result.dead_npcs || []).forEach((id) => {
                const trueId = resolveNpcId(id);
                const deadNpc = (scenarioData?.roles || []).find((r) => r.id === trueId);
                if (deadNpc) {
                    const killMsg = `${deadNpc.name} ${loc('charsDead', gameLanguage)}`;
                    newHistoryItems.push({
                        type: 'gm',
                        tag: 'GM',
                        texts: [killMsg],
                        highlight: loc('outcomeAllDead', gameLanguage).replace(/[【】\s]/g, '') || '☠',
                        showSuspicion: false,
                        audioUrl: deadUrls[trueId],
                        voiceText: killMsg,
                        voiceName: 'Fenrir',
                        isSystemVoice: true
                    });
                }
            });

            setChatHistory((prev) => [...prev, ...newHistoryItems]);
        } catch (e) {
            setChatHistory((prev) => [
                ...prev,
                { type: 'gm', tag: 'System Error', texts: [loc('commError', gameLanguage).replace('{msg}', e.message)], showSuspicion: false }
            ]);
        } finally {
            setIsTyping(false);
            setTypingState('');
        }
    };

    const renderMenus = () => {
        if (gameState === 'mainMenu') {
            return (
                <MainMenu
                    onNewGame={() => setGameState('setup')}
                    onLoadGame={() => handleLoadGame()}
                    onImport={handleLoadGame}
                    onSettings={() => setGameState('settings')}
                    hasSave={hasSave}
                    language={gameLanguage}
                    setLanguage={setGameLanguage}
                    onNotify={showToast}
                />
            );
        }
        if (gameState === 'setup') {
            return (
                <SetupMenu
                    onStartGenerate={handleStartGenerate}
                    onBack={() => setGameState('mainMenu')}
                    lang={gameLanguage}
                    apiProvider={apiProvider}
                    apiModel={apiModel}
                    apiKey={apiKey}
                />
            );
        }
        if (gameState === 'settings') {
            return (
                <SettingsMenu
                    apiProvider={apiProvider}
                    setApiProvider={setApiProvider}
                    apiModel={apiModel}
                    setApiModel={setApiModel}
                    apiKey={apiKey}
                    setApiKey={setApiKey}
                    enableTTS={enableTTS}
                    setEnableTTS={setEnableTTS}
                    onBack={() => setGameState('mainMenu')}
                    lang={gameLanguage}
                />
            );
        }
        if (gameState === 'generating') return <LoadingScreen text={loadingPhase} />;
        if (gameState === 'evaluating') return <LoadingScreen text={loc('evaluating', gameLanguage)} />;
        if (gameState === 'roleSelection') {
            return (
                <RoleSelectionScreen
                    scenarioData={scenarioData}
                    portraits={portraits}
                    bgAudioUrl={bgAudioUrl}
                    enableTTS={enableTTS}
                    onStart={handleStartPlaying}
                    lang={gameLanguage}
                    ttsKey={ttsKey}
                />
            );
        }
        return null;
    };

    const isInteractive = gameState === 'playing';
    const blurStyle = gameState !== 'playing' && gameState !== 'evaluating' ? 'blur(7px)' : 'none';

    return (
        <div className="app-shell">
            <style>{styles}</style>

            {toastMsg && <div className="toast-banner">{toastMsg}</div>}
            {renderMenus()}

            <ToolModal
                toolType={activeModal}
                scenarioData={scenarioData}
                portraits={portraits}
                sceneImage={sceneImage}
                playerRole={playerRole}
                playerLocation={playerLocation}
                npcStates={npcStates}
                inventory={inventory}
                clues={clues}
                onClose={() => setActiveModal(null)}
                onMove={handleMove}
                onSolveSubmit={handleSolveSubmit}
                onSaveLocal={handleSaveGame}
                onExportSave={handleExportSave}
                onConfirmExit={() => setGameState('mainMenu')}
                lang={gameLanguage}
            />

            {/* Responsive Mobile/Tablet Tab Navigation */}
            <div className="mobile-tabs" style={{ filter: blurStyle, pointerEvents: isInteractive ? 'auto' : 'none' }}>
                <button className={`mobile-tab-btn ${mobileTab === 'profile' ? 'active' : ''}`} onClick={() => setMobileTab('profile')}>
                    {loc('tabProfile', gameLanguage)}
                </button>
                <button className={`mobile-tab-btn ${mobileTab === 'chat' ? 'active' : ''}`} onClick={() => setMobileTab('chat')}>
                    {loc('tabChat', gameLanguage)}
                </button>
                <button className={`mobile-tab-btn ${mobileTab === 'tools' ? 'active' : ''}`} onClick={() => setMobileTab('tools')}>
                    {loc('tabTools', gameLanguage)}
                </button>
            </div>

            <div className="layout-grid" style={{ filter: blurStyle, pointerEvents: isInteractive ? 'auto' : 'none' }}>
                <SidebarLeft
                    playerRole={playerRole}
                    playerLocation={playerLocation}
                    scenarioData={scenarioData}
                    portraits={portraits}
                    lang={gameLanguage}
                    isMobileVisible={mobileTab === 'profile'}
                />

                <div className={`col-center ${mobileTab === 'chat' ? 'mobile-visible' : ''}`}>
                    <div className="chat-scroll-area custom-scroll" ref={scrollRef}>
                        {chatHistory.map((msg, idx) => {
                            const isLatestSuspicion = msg.showSuspicion && idx === chatHistory.length - 1;
                            const canGenerateAudio = Boolean(msg.voiceText && msg.voiceText.trim() !== '' && enableTTS);
                            const delta = msg.suspicionDelta || 0;

                            return (
                                <div
                                    key={idx}
                                    className={`message msg-${msg.type}`}
                                    style={{ marginTop: msg.type === 'npc' ? '2rem' : '0' }}
                                >
                                    {msg.type === 'npc' && msg.npcId && portraits[msg.npcId] ? (
                                        <div className="npc-header-badge">
                                            <img src={portraits[msg.npcId]} alt={safeText(msg.tag)} className="npc-avatar-float" />
                                            <div className="brass-tag" style={{ position: 'relative', top: 0, left: 0, fontSize: '0.76rem', padding: '3px 8px' }}>
                                                {safeText(msg.tag)}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="brass-tag">{safeText(msg.tag)}</div>
                                    )}

                                    {msg.actionDesc && (
                                        <div style={{ opacity: 0.72, fontStyle: 'italic', fontSize: '0.92rem' }}>
                                            ({stripHtml(msg.actionDesc)})
                                        </div>
                                    )}

                                    {(msg.texts || []).map((text, i) => (
                                        <div key={i} className="chinese-text">{stripHtml(text)}</div>
                                    ))}

                                    {msg.highlight && (
                                        <div className="chinese-text highlight">{safeText(msg.highlight)}</div>
                                    )}

                                    {canGenerateAudio && (
                                        <VoicePlayer
                                            text={msg.voiceText}
                                            lang={gameLanguage}
                                            apiKey={ttsKey}
                                            voiceName={msg.voiceName}
                                            isSystem={msg.isSystemVoice}
                                            prefetchedUrl={msg.audioUrl}
                                            enabled={enableTTS}
                                            isDark={msg.type === 'gm'}
                                            autoPlay={false}
                                        />
                                    )}

                                    {msg.showSuspicion && (
                                        <div className="suspicion-label">
                                            <span className="suspicion-text">{loc('suspicionLevel', gameLanguage)}</span>
                                            <span className={`suspicion-value ${isFlashing && isLatestSuspicion ? 'flash-active' : ''}`}>
                                                {msg.suspicionVal}%
                                            </span>
                                            {delta !== 0 && (
                                                <span className={`suspicion-delta ${delta > 0 ? 'delta-up' : 'delta-down'}`}>
                                                    {delta > 0 ? `+${delta}%` : `${delta}%`}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {isTyping && (
                            <div className="message msg-npc">
                                <div className="brass-tag">GM</div>
                                <div className="typing-indicator">
                                    {typingState === 'llm' ? loc('typingReaction', gameLanguage) : loc('btnVoiceLoad', gameLanguage)}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="input-area">
                        <div className="mode-toggle">
                            <button
                                className={`mode-btn ${interactionMode === 'dialogue' ? 'active' : ''}`}
                                onClick={() => setInteractionMode('dialogue')}
                            >
                                {loc('modeDial', gameLanguage)}
                            </button>
                            <button
                                className={`mode-btn ${interactionMode === 'action' ? 'active' : ''}`}
                                onClick={() => setInteractionMode('action')}
                            >
                                {loc('modeAct', gameLanguage)}
                            </button>
                        </div>
                        <textarea
                            className="chat-input custom-scroll"
                            placeholder={interactionMode === 'dialogue' ? loc('inputPlaceholderDial', gameLanguage) : loc('inputPlaceholderAct', gameLanguage)}
                            value={inputValue}
                            onChange={(e) => setInputValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSend();
                                }
                            }}
                            disabled={isTyping || !isInteractive}
                        />
                        <button className="send-btn" onClick={handleSend} disabled={!inputValue.trim() || isTyping || !isInteractive}>
                            {loc('btnExecute', gameLanguage)}
                        </button>
                    </div>
                </div>

                <SidebarRight
                    onOpenTool={setActiveModal}
                    sceneImage={sceneImage}
                    lang={gameLanguage}
                    clues={clues}
                    isMobileVisible={mobileTab === 'tools'}
                />
            </div>

            <div className="bottom-actions" style={{ filter: blurStyle, pointerEvents: isInteractive ? 'auto' : 'none' }}>
                <button className="action-btn" onClick={handleSearch} disabled={isTyping}>
                    {loc('btnSearch', gameLanguage)}
                </button>
                <button className="action-btn btn-solve" onClick={() => setActiveModal('solve')} disabled={isTyping}>
                    {loc('btnSolve', gameLanguage)}
                </button>
                <button className="action-btn" onClick={() => setActiveModal('save')} disabled={isTyping}>
                    {loc('btnSaveMenu', gameLanguage)}
                </button>
                <button className="action-btn" onClick={() => setActiveModal('exitConfirm')} disabled={isTyping}>
                    {loc('btnExit', gameLanguage)}
                </button>
            </div>
        </div>
    );
}