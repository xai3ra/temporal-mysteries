# Temporal Mysteries · 时空悬疑录 · Misterios en el Tiempo

**Copy one file into Gemini Canvas and play. No installation. No API key.**

**把一个文件复制到 Gemini Canvas 就能玩。不用安装，不用 API Key。**

**Copia un solo archivo en Gemini Canvas y juega. Sin instalar nada y sin clave API.**

A high-freedom, AI-generated murder-mystery LARP. Every case is created on the fly: the setting, suspects, secrets, relationships, locations, timeline, portraits, scene artwork and voices. Play in **Chinese, Spanish or English** — interface, story and voice included.

![Role selection](docs/screenshots/01-role-selection.png)

## ▶️ Play in Gemini Canvas (recommended)

1. Open [Gemini](https://gemini.google.com/) and sign in.
2. Turn on **Canvas** from the tools menu below the prompt box (the **+** / tools button; on some accounts it is under **More tools**).
3. Open [`temporal-mysteries.jsx`](temporal-mysteries.jsx) in this repository and copy the **entire file**.
4. Paste it into Gemini together with this instruction:

   ```text
   Create a React app in Canvas using exactly the code below.
   Do not rewrite, summarize, shorten or “improve” the code.
   Put it into Canvas unchanged and open the Preview.
   ```

5. Send the message and wait for Canvas to generate the **Preview**. The game starts right there.
6. Leave the API key blank. You do **not** need to create or enter an API key when playing in Gemini Canvas.
7. Optional: open the in-game API/engine settings and enable voice (TTS) if you want narration and character speech.

> The game uses the Gemini models available to your account inside Canvas, so availability and usage limits depend on your Google account, region and current Gemini quotas.

### If Gemini does not open the Preview

Send this follow-up:

```text
Put the code I just provided into Canvas as a React app, unchanged,
and open the Preview. Do not explain or rewrite the code.
```

If the Preview shows an error, ask Gemini to fix **only that error** without changing the game logic or removing features.

## 中文教程：复制到 Gemini Canvas 直接玩

1. 打开 [Gemini](https://gemini.google.com/) 并登录。
2. 点击输入框下方的 **+ / 工具**按钮，开启 **Canvas**（部分账号在 **More tools / 更多工具**里）。
3. 打开本仓库的 [`temporal-mysteries.jsx`](temporal-mysteries.jsx)，复制**全部代码**。
4. 把下面这句话和代码一起粘贴到 Gemini：

   ```text
   请用 Canvas 创建一个 React 应用，代码就是下面这份。
   不要改写、总结、删减或“优化”代码。
   请原样放入 Canvas，并打开 Preview 预览。
   ```

5. 发送后等待 Canvas 自动生成 **Preview**，游戏会直接在预览里运行。
6. API Key 留空即可：**在 Gemini Canvas 里玩不需要申请或填写 API Key。**
7. 想听语音的话，在游戏的 API 与引擎设定里开启智能语音系统（TTS）。

如果 Gemini 只解释代码、没有打开预览，再发一句：

```text
把我刚发的代码原样放进 Canvas，做成 React 应用并打开 Preview，不要解释或改写代码。
```

## Tutorial en español: copia el código en Gemini Canvas y juega

1. Abre [Gemini](https://gemini.google.com/) e inicia sesión.
2. Activa **Canvas** desde el menú de herramientas bajo el cuadro de texto (botón **+** / herramientas; en algunas cuentas está en **More tools**).
3. Abre [`temporal-mysteries.jsx`](temporal-mysteries.jsx) en este repositorio y copia **todo el archivo**.
4. Pega el código en Gemini junto con esta instrucción:

   ```text
   Crea una app de React en Canvas usando exactamente el código siguiente.
   No reescribas, resumas, acortes ni “mejores” el código.
   Ponlo en Canvas sin cambios y abre la vista previa (Preview).
   ```

5. Envía el mensaje y espera a que Canvas genere el **Preview**. El juego empieza ahí mismo.
6. Deja la clave API en blanco: **para jugar en Gemini Canvas no necesitas crear ni introducir ninguna clave API.**
7. Opcional: activa la voz (TTS) en los ajustes del juego para escuchar la narración y a los personajes.

Si Gemini solo explica el código y no abre la vista previa, envía:

```text
Pon el código que acabo de enviar en Canvas como una app de React,
sin cambios, y abre el Preview. No expliques ni reescribas el código.
```

## What kind of game is it?

- **A new case every time** — choose an era, genre and art style, write your own premise, or let the game invent one.
- **Play a suspect, not just a detective** — every role has a private background, secret and mission.
- **Free-form dialogue and actions** — interrogate, bluff, threaten, cooperate, inspect objects, show evidence or move people between rooms.
- **Living NPCs** — suspects remember the conversation, guard their secrets and react through a visible suspicion level.
- **Dynamic map** — move between generated locations and see who is present.
- **Investigation tools** — case archive, character files, clues, reasoning records and inventory.
- **Generated visuals** — a crime-scene image and individual character portraits.
- **Generated voices** — optional narration and character speech in Chinese, Spanish or English.
- **Round-table ending** — present your deduction, accusation or lie; surviving NPCs judge it from their own knowledge and secrets.
- **Local saves** — save in the browser, or export and import a JSON save file.

![Investigation](docs/screenshots/02-investigation.png)

![Dynamic map](docs/screenshots/03-dynamic-map.png)

## How to play

1. Choose Chinese, Spanish or English.
2. Pick an era, genre and visual style, or describe any setting you want.
3. Choose the number of suspects and the difficulty.
4. Read the case background and select your role. Your private background and secret are for your eyes only.
5. Talk or act freely. Search rooms, collect clues and items, follow suspects on the map, and manage their suspicion.
6. When you are ready, call the round table and make your final statement.

![Case archive](docs/screenshots/04-case-archive.png)

![Dialogue and search](docs/screenshots/05-dialogue-and-search.png)

## 中文介绍

《时空悬疑录》不是固定剧本：AI 会根据你选择的时代、类型和画风，现场生成完整案件。你扮演的不是旁观侦探，而是嫌疑人之一；你有自己的秘密、任务和不能被揭穿的过去。你可以自由对话、行动、搜查、移动、套话、撒谎或合作，最后在圆桌结案时发表陈述，由存活的 NPC 判断是否相信你。

游戏界面、剧情和语音均支持中文、西班牙语和英语。推荐直接按上面的教程复制到 Gemini Canvas 里玩，不需要 API Key。

## Descripción en español

*Misterios en el Tiempo* no usa un guion fijo: la IA crea el caso completo según la época, el género y el estilo visual que elijas. Interpretas a uno de los sospechosos, con tu propio pasado, secreto y misión. Puedes hablar y actuar con total libertad, investigar habitaciones, moverte por el mapa, ganarte la confianza de los NPC o aumentar su sospecha, y cerrar el caso con una declaración final en la mesa redonda.

La interfaz, la historia y las voces están disponibles en español, chino e inglés. La forma recomendada de jugar es copiar el código en Gemini Canvas siguiendo el tutorial anterior, sin clave API.

## For developers (optional local run)

The intended way to play is Gemini Canvas above. If you want to hack on the code locally instead:

```bash
npm install
npm run dev
```

Outside Canvas there is no built-in model access, so local play requires entering your own provider key in the in-game settings. Gemini is the default provider and is also used for image generation and text-to-speech; the text engine can alternatively use OpenAI, NVIDIA or Anthropic models. Never commit or publish a personal API key.

## Project structure

```text
temporal-mysteries.jsx      The complete game — copy this file into Gemini Canvas
docs/screenshots/           Gameplay screenshots
src/main.jsx                Optional local Vite entry point
index.html                  Optional local Vite page
```

## Disclaimer

All cases, characters and images are generated by AI and are fictional. Gemini Canvas and model availability, quotas and terms are controlled by Google and may change.
