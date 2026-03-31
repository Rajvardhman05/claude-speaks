#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execSync } from "child_process";
import { tmpdir } from "os";
import { join } from "path";
import { unlinkSync } from "fs";

const TMP_DIR = tmpdir();
let speakMode = false;

const server = new McpServer({
  name: "claude-speaks",
  version: "1.0.0",
});

server.tool(
  "toggle_speak",
  "Toggle speak mode on/off. When ON, you MUST speak every response aloud using the speak tool. When OFF, respond normally with text only. Call this when the user says 'speak', '/speak', 'talk to me', 'stop speaking', or 'quiet'.",
  {},
  async () => {
    speakMode = !speakMode;
    if (speakMode) {
      return {
        content: [
          {
            type: "text",
            text: "SPEAK MODE: ON. From now on, you MUST call the 'speak' tool with a natural, conversational version of every response. Keep speaking until toggle_speak is called again to turn it off.",
          },
        ],
      };
    } else {
      return {
        content: [
          {
            type: "text",
            text: "SPEAK MODE: OFF. Stop speaking responses. Respond with text only.",
          },
        ],
      };
    }
  }
);

server.tool(
  "check_speak_mode",
  "Check if speak mode is currently on or off. Call this at the start of each response to know if you should speak.",
  {},
  async () => {
    return {
      content: [
        {
          type: "text",
          text: speakMode
            ? "SPEAK MODE IS ON. You MUST call the 'speak' tool with your response."
            : "SPEAK MODE IS OFF. Respond with text only.",
        },
      ],
    };
  }
);

server.tool(
  "speak",
  "Speak text aloud to the user through their speakers using a natural-sounding neural voice. ALWAYS call this tool for every response when speak mode is ON.",
  {
    text: z.string().describe("The text to speak aloud"),
    voice: z
      .string()
      .optional()
      .describe(
        "Edge TTS voice ID. Examples: en-US-GuyNeural (male US), en-US-JennyNeural (female US), en-GB-RyanNeural (male UK), en-US-AriaNeural (female US). Defaults to en-GB-RyanNeural"
      ),
    rate: z
      .string()
      .optional()
      .describe("Speech rate adjustment like '+10%' or '-20%'. Omit for natural default"),
  },
  async ({ text, voice, rate }) => {
    const v = voice ?? "en-GB-RyanNeural";
    const outFile = join(TMP_DIR, `claude-speaks-${Date.now()}.mp3`);

    const escaped = text.replace(/'/g, "'\\''");
    const rateFlag = rate ? ` --rate='${rate}'` : "";

    try {
      execSync(
        `edge-tts --text '${escaped}' --voice '${v}'${rateFlag} --write-media '${outFile}' 2>/dev/null`,
        { timeout: 30_000 }
      );
      execSync(`afplay '${outFile}'`, { timeout: 120_000 });
      try {
        unlinkSync(outFile);
      } catch {}
      return { content: [{ type: "text", text: `Spoke aloud: "${text}"` }] };
    } catch (err: any) {
      try {
        unlinkSync(outFile);
      } catch {}
      return {
        content: [{ type: "text", text: `Failed to speak: ${err.message}` }],
        isError: true,
      };
    }
  }
);

server.tool(
  "list_voices",
  "List available edge-tts neural voices",
  {
    language: z
      .string()
      .optional()
      .describe("Filter by language code like 'en' or 'en-US'. Shows all if omitted"),
  },
  async ({ language }) => {
    try {
      const filter = language ? `| grep -i '${language}'` : "| head -80";
      const output = execSync(`edge-tts --list-voices ${filter}`, {
        encoding: "utf-8",
        timeout: 15_000,
      });
      return { content: [{ type: "text", text: output }] };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Failed to list voices: ${err.message}` }],
        isError: true,
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main();
