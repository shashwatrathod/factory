// Builds both plugins from src/ and core/. Output in dist/ is committed so it can be installed directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (...p) => path.join(root, 'src', ...p);
const meta = YAML.parse(fs.readFileSync(src('plugin.yaml'), 'utf8'));

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const json = (v) => JSON.stringify(v, null, 2) + '\n';

function frontmatter(file) {
  const [, head, body] = fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  return { head: YAML.parse(head), body };
}
const document = (head, body) => `---\n${YAML.stringify(head, { lineWidth: 0 })}---\n${body}`;

const HARNESS = {
  claude: {
    skillName: (n) => n,
    ctl: 'node "${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs"',
    spawner: 'the Agent tool (`subagent_type` as named, `model` from `run next` when given)',
    agent: (n) => `factory:${n}`,
    command: (n) => `/factory:${n}`,
    stageSkill: 'factory:<skill>',
    skillFile: (n) => `\${CLAUDE_PLUGIN_ROOT}/skills/${n}/SKILL.md`,
    preamble: '',
    models: { deep: 'opus', fast: 'sonnet' },
    tools: { read: ['Read', 'Grep', 'Glob'], edit: ['Edit', 'Write'], shell: ['Bash'], web: ['WebFetch', 'WebSearch'] },
    matchers: { shell: 'Bash', edit: 'Edit|Write|NotebookEdit', other: 'Read|Agent|Task|Skill' },
  },
  antigravity: {
    skillName: (n) => `factory-${n}`,
    ctl: 'node "<SKILL_DIR>/../../bin/factoryctl.mjs"',
    spawner: '`invoke_subagent` with that custom agent',
    agent: (n) => n,
    command: (n) => `/factory-${n}`,
    stageSkill: 'factory-<skill>',
    skillFile: (n) => `<SKILL_DIR>/../factory-${n}/SKILL.md`,
    preamble: '> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.\n> Where this says `$ARGUMENTS`, use the text the user typed after the command.\n\n',
    models: { deep: 'pro', fast: 'flash' },
    tools: { read: ['read_file'], edit: ['edit_file', 'write_file'], shell: ['run_command'], web: [] },
    matchers: { shell: 'run_command', edit: 'edit_file|write_file', other: 'read_file|invoke_subagent' },
  },
};

function render(text, name) {
  const h = HARNESS[name];
  return text
    .replace(/<!-- harness:(\w+) -->\n([\s\S]*?)<!-- \/harness -->\n/g, (_, which, body) => (which === name ? body : ''))
    .replaceAll('{{TOOL_USE}}', fs.readFileSync(src('shared', 'tool-use.md'), 'utf8'))
    .replaceAll('{{DOCUMENTS}}', fs.readFileSync(src('shared', 'documents.md'), 'utf8'))
    .replaceAll('{{CTL}}', h.ctl)
    .replaceAll('{{SPAWNER}}', h.spawner)
    .replaceAll('{{STAGE_SKILL}}', h.stageSkill)
    .replace(/\{\{AGENT:([\w-]+)\}\}/g, (_, n) => h.agent(n))
    .replace(/\{\{CMD:([\w-]+)\}\}/g, (_, n) => h.command(n))
    .replace(/\{\{SKILL_FILE:([\w-]+)\}\}/g, (_, n) => h.skillFile(n));
}

function skills(name, out) {
  const h = HARNESS[name];
  for (const skill of fs.readdirSync(src('skills'))) {
    const dir = path.join(out, 'skills', h.skillName(skill));
    const { head, body } = frontmatter(src('skills', skill, 'SKILL.md'));
    const fm = { name: h.skillName(skill), description: head.description };
    if (name === 'claude') {
      if (head.manual) fm['disable-model-invocation'] = true;
      if (head['argument-hint']) fm['argument-hint'] = head['argument-hint'];
    }
    write(path.join(dir, 'SKILL.md'), document(fm, h.preamble + render(body, name)));
    const refs = src('skills', skill, 'references');
    if (fs.existsSync(refs)) fs.cpSync(refs, path.join(dir, 'references'), { recursive: true });
  }
}

function agents(name, out) {
  const h = HARNESS[name];
  const toolUse = fs.readFileSync(src('shared', 'tool-use.md'), 'utf8');
  for (const file of fs.readdirSync(src('agents'))) {
    const { head, body } = frontmatter(src('agents', file));
    const tools = head.capabilities.flatMap((c) => h.tools[c]);
    const fm = name === 'claude'
      ? { name: head.name, description: head.description, model: h.models[head.tier], tools: tools.join(', ') }
      : {
          name: head.name,
          description: head.description,
          model: h.models[head.tier],
          tools: [...tools, 'send_message'],
          mainAgent: false,
          subagent: true,
          commandExecutionPolicy: 'auto',
        };
    write(path.join(out, 'agents', file), document(fm, render(`${body}\n${toolUse}`, name)));
  }
}

function hooks(name, out) {
  const h = HARNESS[name];
  const defs = YAML.parse(fs.readFileSync(src('hooks', 'hooks.src.yaml'), 'utf8')).filter((d) => !d.only || d.only === name);
  const events = {};
  for (const d of defs) {
    const command = name === 'claude'
      ? `node "\${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs" hook ${d.event}`
      : `node ./bin/factoryctl.mjs hook ${d.event} --harness antigravity`;
    const handler = { type: 'command', command, timeout: d.timeout };
    const matcher = d.tools?.map((t) => h.matchers[t]).join('|');
    // Antigravity wants a flat handler list for events without a matcher.
    events[d.event] = [matcher ? { matcher, hooks: [handler] } : name === 'claude' ? { hooks: [handler] } : handler];
  }
  if (name === 'claude') write(path.join(out, 'hooks', 'hooks.json'), json({ hooks: events }));
  else write(path.join(out, 'hooks.json'), json({ 'software-factory': events }));
}

const bundled = await build({
  entryPoints: [path.join(root, 'core/factoryctl/bin/factoryctl.mjs')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  write: false,
  banner: { js: "#!/usr/bin/env node\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);" },
});

for (const name of Object.keys(HARNESS)) {
  const out = path.join(root, 'dist', name);
  fs.rmSync(out, { recursive: true, force: true });
  write(path.join(out, 'bin', 'factoryctl.mjs'), bundled.outputFiles[0].text);
  fs.cpSync(path.join(root, 'core/factoryctl/dashboard'), path.join(out, 'dashboard'), { recursive: true });
  fs.cpSync(src('templates'), path.join(out, 'templates'), { recursive: true });
  skills(name, out);
  agents(name, out);
  hooks(name, out);
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'));
  fs.copyFileSync(path.join(root, 'src', 'README.plugin.md'), path.join(out, 'README.md'));
}

const { name, displayName, version, description, author, license, keywords, suggestedPrompts, marketplace } = meta;
write(path.join(root, 'dist/claude/.claude-plugin/plugin.json'),
  json({ name, version, description, author: { name: author }, license, keywords }));
write(path.join(root, 'dist/antigravity/plugin.json'),
  json({ $schema: 'https://antigravity.google/schemas/v1/plugin.json', name, displayName, version, description, author: { name: author }, license, keywords, suggestedPrompts }));
fs.cpSync(src('rules'), path.join(root, 'dist/antigravity/rules'), { recursive: true });
write(path.join(root, '.claude-plugin/marketplace.json'),
  json({ name: marketplace, owner: { name: author }, plugins: [{ name, source: './dist/claude', description }] }));
console.log('built dist/claude and dist/antigravity');
