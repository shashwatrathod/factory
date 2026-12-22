import fs from 'node:fs';
import path from 'node:path';
import { git, globToRegExp, repoRoot } from './util.mjs';
import { loadConfig } from './config.mjs';
import { addEvent, currentId, loadRun } from './run.mjs';
import { noteSpawn, resolveRun, spawnRun } from './attribution.mjs';
import { HUMAN_OWNED, agentsSection, guarded, isSetUp, modeOf } from './layout.mjs';

const PROTECTED = [...HUMAN_OWNED, '.factory/current'];
const STATE_FILES = /\.factory\/runs\/[^\s'"]*(run\.json|events\.jsonl|gates\/|verify\.json|critique\.json|\/policy(\/|$))/;

// `2>&1` and `>/dev/null` change no file.
const HARMLESS_REDIRECT = /(?:\d|&)?>>?\s*(?:&\d|\/dev\/null)/g;

const COPIER = /(^|\/)(cp|mv|install|ln|rsync)$/;
const POLICY_NAMES = ['CHARTER.md', 'factory.yaml', '.gitignore', 'current'];
// A folder that holds policy, here or in a worktree.
const POLICY_FOLDER = /^(\.factory\/worktrees\/[^/]+\/)?(\.factory|docs(\/factory)?)$/;

/**
 * The paths a copy, move or link would write: the destination and, in case it is a folder, the destination joined
 * with each source's name. A source whose names cannot be known (a glob, a folder's contents) stands for every
 * policy name it could be.
 */
function copyTargets(segment, cwd) {
  const words = segment.replace(/\d?>>?\s*\S+|<\s*\S+/g, ' ').split(/\s+/)
    .map((w) => w.replace(/["']/g, '').replace(/^\{\}$/, '*').replace(/^[\\({`$]+|[)}`&]+$/g, '')).filter(Boolean);
  const at = words.findIndex((w) => COPIER.test(w));
  if (at < 0) return [];
  const verb = words[at].match(COPIER)[2];
  const sources = [];
  let target;
  for (let i = at + 1; i < words.length; i++) {
    // `-t` names the destination folder, except for rsync, where it keeps times.
    const flag = verb !== 'rsync' && words[i].match(/^(?:--target-directory(?:=|$)|-[a-zA-Z]*?t)(.*)$/);
    if (flag) target = flag[1] || words[++i];
    else if (!words[i].startsWith('-')) sources.push(words[i]);
  }
  if (target === undefined) {
    if (sources.length < 2) return [];
    target = sources.pop();
  }
  const inside = cwd && path.isAbsolute(target) ? path.relative(cwd, target) : null;
  const dest = path.posix.normalize(inside === null || inside.startsWith('..') ? target : inside || '.').replace(/(.)\/+$/, '$1');
  const out = [dest];
  for (const source of sources.length ? sources : ['*']) {
    const name = /\/\.$/.test(source) ? '.' : path.posix.basename(source);
    const glob = /[*?[]/.test(name);
    if (glob || name === '.' || ((verb === 'cp' || verb === 'rsync') && source.endsWith('/'))) {
      const pattern = glob ? globToRegExp(name.replace(/\[[^\]]*\]/g, '?')) : null;
      out.push(...POLICY_NAMES.filter((n) => !pattern || pattern.test(n)).map((n) => path.posix.join(dest, n)));
      continue;
    }
    const joined = path.posix.join(dest, name);
    out.push(joined);
    // Copying a whole policy folder replaces what is in it.
    if (POLICY_FOLDER.test(joined)) out.push(...[...POLICY_NAMES, 'factory/CHARTER.md'].map((n) => path.posix.join(joined, n)));
  }
  return out;
}

/** Whether a shell segment writes to a path matching `test`. Reading or copying from it is fine. */
function writesTo(segment, test, cwd) {
  const s = segment.replace(HARMLESS_REDIRECT, ' ');
  const redirected = [...s.matchAll(/>>?\s*["']?([^\s"'<>;&|()]+)/g)].map((m) => m[1]);
  if (redirected.some(test) || copyTargets(s, cwd).some(test)) return true;
  const words = s.split(/\s+/).map((w) => w.replace(/^["']+|["']+$/g, '')).filter(Boolean);
  if (/\b(tee|mv|rm|truncate|dd|writeFile\w*)\b/.test(s) || /\bsed\b.*\s(-i|--in-place)/.test(s)) return words.some(test);
  return false;
}

// The factory folder itself, or a pattern that takes everything in it.
const WHOLE_FACTORY = /(^|\/)\.factory(\*|\/\.?\*+|\/\.)?$/;

/** Whether a shell segment deletes or moves away `.factory`, which in private mode has no other copy. */
function removesFactory(segment) {
  const words = segment.replace(HARMLESS_REDIRECT, ' ').split(/\s+/)
    .map((w) => w.replace(/["']/g, '').replace(/^[\\({`$]+|[)}`&]+$/g, '').replace(/\/+$/, '')).filter(Boolean);
  const at = words.findIndex((w) => /(^|\/)(rm|mv)$/.test(w));
  if (at < 0) return false;
  const rest = words.slice(at + 1);
  const moves = words[at].endsWith('mv');
  // Where `mv` moves things to is not what goes away: the value of `-t`, else the last word.
  const into = moves ? rest.findIndex((w) => /^(-[a-zA-Z]*t|--target-directory)$/.test(w)) : -1;
  const named = moves && rest.some((w) => /^(-[a-zA-Z]*t|--target-directory)/.test(w));
  const args = rest.filter((w, i) => !w.startsWith('-') && !(into >= 0 && i === into + 1));
  return (moves && !named ? args.slice(0, -1) : args).some((w) => WHOLE_FACTORY.test(w));
}

/** `git clean -x` or `-X` deletes ignored files, which is what private factory files are. */
function cleansIgnored(segment) {
  const rest = segment.match(/\bgit(?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=\S+)?))*\s+clean\b(.*)$/)?.[1];
  if (rest === undefined) return false;
  const args = rest.split(/\s+/);
  const end = args.indexOf('--');
  return args.slice(0, end < 0 ? args.length : end).some((a) => /^["']?-[a-zA-Z]*[xX]/.test(a));
}

// What may have no other copy, by path segments. `tree` also covers everything inside.
const IRREPLACEABLE = [
  { path: '.factory' }, { path: '.factory/CHARTER.md' }, { path: '.factory/factory.yaml' }, { path: '.factory/.gitignore' },
  { path: '.factory/current' }, { path: '.factory/decisions', tree: true }, { path: '.factory/sandbox' },
  { path: '.factory/sandbox/Dockerfile' }, { path: '.factory/sandbox/compose.yaml' },
  { path: 'docs/factory' }, { path: 'docs/factory/CHARTER.md' }, { path: 'docs/factory/decisions', tree: true },
];
const REMOVER = /(^|\/)(rm|mv|rmdir|unlink|shred)$/;

/** `a{b,c}d` as the shell would expand it. */
function braces(word) {
  const group = word.match(/\{([^{}]*,[^{}]*)\}/);
  if (!group) return [word];
  return group[1].split(',').slice(0, 32)
    .flatMap((part) => braces(word.slice(0, group.index) + part + word.slice(group.index + group[0].length)));
}

// As in the shell, a pattern that does not start with a dot matches no dot file.
const segmentMatches = (pattern, name) => pattern === name ||
  (/[*?[]/.test(pattern) && (pattern.startsWith('.') || !name.startsWith('.')) &&
    globToRegExp(pattern.replace(/\*+/g, '*').replace(/\[[^\]]*\]/g, '?')).test(name));

/** Path segments from the factory folder (or `docs/factory`) on, or null when the path does not reach it. */
function policySegments(word, cwd) {
  const relative = cwd && path.isAbsolute(word) ? path.relative(cwd, word) : word;
  const parts = path.posix.normalize(relative.startsWith('..') ? word : relative || '.').split('/').filter((p) => p && p !== '.');
  const at = parts.findIndex((p, i) => segmentMatches(p, '.factory') || (p === 'docs' && parts[i + 1] === 'factory'));
  return at < 0 ? null : parts.slice(at);
}

/** Whether removing `segments` could take a policy or decision file with it. */
const reaches = (segments) => IRREPLACEABLE.some(({ path: entry, tree }) => {
  const names = entry.split('/');
  if (tree ? segments.length < names.length : segments.length !== names.length) return false;
  if (segments.at(-1).endsWith('.factory-proposed')) return false;
  return names.every((name, i) => segmentMatches(segments[i], name));
});

/** Whether a shell segment deletes or moves policy by a wildcard, braces, `find` or by naming a folder of it. */
function removesPolicy(segment, cwd) {
  const words = segment.replace(HARMLESS_REDIRECT, ' ').split(/\s+/)
    .map((w) => w.replace(/["']/g, '').replace(/^[\\(`$]+|[)`&]+$/g, '')).filter(Boolean);
  const find = words.findIndex((w) => /(^|\/)find$/.test(w));
  if (find >= 0 && words.some((w, i) => w === '-delete' || (/^-(exec|ok)/.test(w) && REMOVER.test(words[i + 1] || '')))) {
    const rest = words.slice(find + 1);
    const end = rest.findIndex((w) => /^[-!(]/.test(w) || w === '');
    // `find` walks everything below its starting points.
    return rest.slice(0, end < 0 ? rest.length : end).flatMap(braces).some((root) => {
      const segments = policySegments(root, cwd);
      return segments !== null && IRREPLACEABLE.some(({ path: entry, tree }) => {
        const names = entry.split('/');
        return (tree || segments.length <= names.length) && segments.slice(0, names.length).every((s, i) => segmentMatches(s, names[i]));
      });
    });
  }
  const at = words.findIndex((w) => REMOVER.test(w));
  if (at < 0) return false;
  const rest = words.slice(at + 1);
  const moves = words[at].endsWith('mv');
  const into = moves ? rest.findIndex((w) => /^(-[a-zA-Z]*t|--target-directory)$/.test(w)) : -1;
  const named = moves && rest.some((w) => /^(-[a-zA-Z]*t|--target-directory)/.test(w));
  const args = rest.filter((w, i) => !w.startsWith('-') && !(into >= 0 && i === into + 1));
  return (moves && !named ? args.slice(0, -1) : args).flatMap(braces).some((word) => {
    const segments = policySegments(word, cwd);
    return segments !== null && reaches(segments);
  });
}

const defaultBranches = (cwd) => {
  const head = git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], { allowFail: true });
  return [...new Set(['main', 'master', head?.replace(/^origin\//, '')].filter(Boolean))];
};

/**
 * Returns a reason to block a shell command, or null. This is a guardrail against mistakes,
 * not a security boundary: branch protection on the remote is what actually enforces merges.
 */
export function guardCommand(command, { cwd } = {}) {
  const segments = command.split(/&&|\|\||;|\n|\|/).map((s) => s.trim()).filter(Boolean);
  const current = () => git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true });
  for (const seg of segments) {
    if (/\bgh\s+pr\s+(merge|ready)\b/.test(seg) || /\bgh\s+pr\s+review\b.*--approve/.test(seg))
      return 'the factory never merges, approves or readies a PR; a human does that';
    if (/\bgh\s+api\b.*\/merge\b/.test(seg)) return 'the factory never merges a PR';
    const push = seg.match(/\bgit\b.*?\bpush\b(.*)$/);
    if (push) {
      const args = push[1].split(/\s+/).filter(Boolean);
      if (args.some((a) => /^(-f|--force|--force-with-lease.*|--mirror|--delete)$/.test(a) || a.startsWith('+')))
        return 'force pushes and remote deletes are not allowed';
      const refs = args.filter((a) => !a.startsWith('-')).slice(1);
      const targets = refs.length ? refs.map((r) => r.split(':').pop().replace(/^refs\/heads\//, '')) : [current()];
      if (targets.some((t) => defaultBranches(cwd).includes(t === 'HEAD' ? current() : t))) return 'pushing to the default branch is not allowed';
    }
    if (/\bgit\b(\s+-C\s+\S+)?\s+merge\b(?!-)/.test(seg) && !/--abort/.test(seg) && defaultBranches(cwd).includes(current()))
      return 'merging into the default branch is not allowed';
    if (removesFactory(seg)) return 'deleting .factory would remove the factory policy and run data; only a human may do that';
    if (cleansIgnored(seg)) return 'git clean with -x or -X would delete ignored factory files; only a human may do that';
    if (writesTo(seg, (w) => PROTECTED.some((p) => w.includes(p)), cwd)) return 'the charter and factory config are human-owned';
    if (writesTo(seg, (w) => STATE_FILES.test(w), cwd)) return 'run state is changed only through factoryctl';
    // After the two checks above, which give a more exact reason for a file named outright.
    if (removesPolicy(seg, cwd)) return 'that would delete or move factory policy or decision files, which may have no other copy; only a human may do that';
  }
  return null;
}

/**
 * True when a `git commit` or `gh pr create|edit` command carries a Claude trailer or footer in its text: a
 * `Co-Authored-By: Claude` or `Claude-Session:` line, or a "Generated with Claude Code" footer.
 */
export function aiTrailer(command) {
  if (!/\bgit\b[^\n]*\bcommit\b|\bgh\s+pr\s+(create|edit)\b/.test(command)) return false;
  return /(^|\n)[ \t>"']*(co-authored-by:[^\n]*\b(claude|anthropic)\b|claude-session:)/i.test(command) || /generated with \[?claude code/i.test(command);
}

/** Commands that record a human's decision. */
export function humanDecision(command) {
  if (!/factoryctl/.test(command)) return null;
  // factoryctl also takes `--run <id>` between the words.
  const words = command.replace(/\s--run(=|\s+)[^\s;&|]+/g, '');
  if (/\bgate\s+decide\b[^;&|\n]*\bapprove\b/.test(words)) return 'approve this gate';
  if (/\brun\s+retry\b/.test(words)) return 'want to retry this blocked run';
  if (/\bpolicy\b[^;&|\n]*\baccept\b/.test(words)) return 'accept the changed charter or config';
  if (/\brun\s+set\b[^;&|\n]*\bapproved_paths=/.test(words)) return 'allow changes to these protected paths';
  return null;
}

export function guardPath(file, root) {
  const rel = path.relative(root, path.resolve(root, file));
  // A worktree copy of a human-owned file ends up in the diff, so it is just as protected.
  const inRepo = rel.replace(/^\.factory\/worktrees\/[^/]+\//, '');
  if (PROTECTED.includes(inRepo)) return 'the charter and factory config are human-owned';
  if (STATE_FILES.test(rel)) return 'run state is changed only through factoryctl';
  return null;
}

const clip = (s, n = 200) => (s && s.length > n ? `${s.slice(0, n)}…` : s);

/** The model a subagent actually ran on, read from its transcript. */
function agentModel(payload) {
  const { agent_transcript_path: own, transcript_path: session, agent_id: agent } = payload;
  const file = own || (session && agent && path.join(session.replace(/\.jsonl$/, ''), 'subagents', `agent-${agent}.jsonl`));
  if (!file || !fs.existsSync(file)) return undefined;
  // The model of the last message that names one: what the agent ran on when it stopped, not what its first
  // message used. Lines that do not parse (a half-written last line) and synthetic placeholders are skipped.
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"model":"claude-')) continue;
    try {
      const model = JSON.parse(lines[i]).message?.model;
      if (typeof model === 'string' && model.startsWith('claude-')) return model;
    } catch { /* not a whole JSON line */ }
  }
  return undefined;
}

/** Handles a hook payload from either harness and returns { stdout, stderr, code }. */
export function handleHook(event, payload, harness = 'claude') {
  const cwd = payload.cwd && fs.existsSync(payload.cwd) ? payload.cwd : payload.workspacePaths?.[0] || process.cwd();
  const ag = harness === 'antigravity';
  const allow = { stdout: ag ? '{}' : '', stderr: '', code: 0 };
  const root = repoRoot(cwd);
  // Do nothing in repositories that never ran init. A missing config does not switch the guards off.
  if (!guarded(root)) return allow;

  const tool = payload.tool_name || payload.toolCall?.name;
  const input = payload.tool_input || payload.toolCall?.args || {};
  const command = input.command || input.CommandLine;
  const file = input.file_path || input.notebook_path || input.TargetFile || input.AbsolutePath || input.path;
  // The run this event belongs to: the one it names (a marker in an agent's prompt, `--run`, the agent's id, a
  // worktree path), else the current run as before.
  const spawning = /^(Agent|Task)$/.test(tool || '');
  const named = spawning
    ? (event === 'PreToolUse' ? noteSpawn(root, { session: payload.session_id, type: input.subagent_type, prompt: input.prompt }) : spawnRun(root, input.prompt))
    : null;
  const id = named || resolveRun(root, event, payload, { command, file, cwd: payload.cwd }) || currentId(root);
  let run = null;
  try { if (id) run = loadRun(root, id); } catch { /* stale pointer */ }

  if (event === 'PreToolUse') {
    const shell = tool === 'Bash' || tool === 'run_command';
    let reason = null;
    if (shell && command) reason = guardCommand(command, { cwd: input.Cwd || cwd });
    else if (/^(Edit|Write|NotebookEdit|edit_file|write_file)$/.test(tool) && file) reason = guardPath(file, root);
    if (!reason && shell && command) {
      // An invalid config must not stop the checks below, least of all the question about a human's decision.
      let cfg = null;
      try { cfg = loadConfig(root); } catch { /* factoryctl reports it; here the strict default applies */ }
      if (cfg?.git?.ai_trailers !== 'allow' && aiTrailer(command)) reason = 'commits and PR text are attributed to the human only: leave out the Claude trailer or footer (git.ai_trailers: allow changes this)';
      const gateCommands = Object.values(cfg?.gates.commands || {}).filter(Boolean);
      if (cfg?.execution.enforce && cfg.execution.mode !== 'host' && !command.includes('factoryctl') && gateCommands.some((c) => command.trim().startsWith(c)))
        reason = 'run tests in the sandbox: factoryctl sandbox exec -- <command>';
    }
    const decision = !reason && shell && command ? humanDecision(command) : null;
    if (decision && run?.unattended) reason = 'an unattended run cannot make a decision that belongs to a human';
    else if (decision) {
      const why = `factory: confirm that YOU ${decision}`;
      return ag
        ? { stdout: JSON.stringify({ decision: 'force_ask', reason: why }), stderr: '', code: 0 }
        : { stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: why } }), stderr: '', code: 0 };
    }
    if (reason) {
      if (run) addEvent(root, run.id, 'guard.blocked', { tool, command: clip(command), file, reason });
      return ag
        ? { stdout: JSON.stringify({ decision: 'deny', reason: `factory: ${reason}` }), stderr: '', code: 0 }
        : { stdout: '', stderr: `factory: ${reason}`, code: 2 };
    }
  }

  if (run && !['done', 'failed'].includes(run.status)) {
    addEvent(root, run.id, `hook.${event}`, { tool, command: clip(command), file, description: clip(input.description), session: payload.session_id || payload.conversationId },
      { agent: payload.agent_type || undefined, agent_id: payload.agent_id || undefined, model: payload.modelName || (event === 'SubagentStop' ? agentModel(payload) : undefined) });
  }
  // A private setup has no AGENTS.md block, so a Claude session is told here. Antigravity has the plugin's rules.
  if (event === 'SessionStart' && !ag && isSetUp(root) && modeOf(root) === 'private') {
    let tier = 'greenfield';
    try { ({ tier } = loadConfig(root)); } catch { /* an invalid config is reported by factoryctl */ }
    const context = { hookEventName: 'SessionStart', additionalContext: agentsSection(root, tier, { absolute: true }) };
    return { stdout: JSON.stringify({ hookSpecificOutput: context }), stderr: '', code: 0 };
  }
  return allow;
}
