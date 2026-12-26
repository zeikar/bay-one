import { LuaEngine, LuaEventMasks, LuaFactory, LuaLibraries, LuaReturn, LuaType } from 'wasmoon';

// Runs a machine's code, which may come from someone else's link. All it can do is ask for keys, wait, and ask what the
// machine's eyes see: it gets no clock, no chance and nothing of the browser, so the same code does the same thing every
// time. (Only `#` of a table with holes in it can come out another way, which Lua leaves open.) A loop without a wait
// is stopped after so many instructions, and it can't take more memory than it is given.

/** How many instructions the hook counts at a time, how many times over the code may do that at once, and how many it gets back in a second. */
const COUNTED = 1000;
const MOST_COUNTS = 40;
const COUNTS_BACK = 240;
/** Asking for keys, too, may not go on for ever within one step. */
const MOST_ASKS = 200;
/** A wait shorter than this, in seconds, lasts to the next step. Runs are written down in thousandths. */
const SHORTEST = 0.001;
/** Little, because one instruction can go through all of it: putting two long words together, say. */
const MOST_BYTES = 256 * 1024;
/** How long the code may think, in milliseconds, and how many more it gets for each second. Nothing but an attack comes near. */
const MOST_THOUGHT = 500;
const THOUGHT_BACK = 200;

/** Goes through a table by its keys in order. Lua's own order hangs on the clock. */
const PRELUDE = `
local yield, sort, next, type, tostring, error, select, pcall = coroutine.yield, table.sort, next, type, tostring, error, select, pcall
function hold(...)
  if select('#', ...) > 8 then error('hold takes at most 8 keys', 2) end
  yield('hold', ...)
end
function wait(seconds) yield('wait', seconds) end
function look(number) return yield('look', number) end
-- These go through all they are given within one instruction, so they aren't given much.
-- What they complain about has to come from the line that called them.
local function little(name, f)
  local function after(ok, ...)
    if ok then return ... end
    error(name .. ': ' .. ..., 2)
  end
  return function(...)
    local n = select('#', ...)
    if n > 16 then error('too many numbers at once', 2) end
    for i = 1, n do
      local v = select(i, ...)
      if type(v) == 'string' and #v > 64 then error('too long for a number', 2) end
    end
    return after(pcall(f, ...))
  end
end
for k, f in next, math do
  if type(f) == 'function' then math[k] = little(k, f) end
end
tonumber = little('tonumber', tonumber)
function pairs(t)
  if type(t) ~= 'table' then error('pairs needs a table', 2) end
  local numbers, words, rest = {}, {}, {}
  for k in next, t do
    local list = type(k) == 'number' and numbers or type(k) == 'string' and words or type(k) == 'boolean' and rest
    if not list then error('pairs can only go through keys that are numbers, strings or booleans', 2) end
    list[#list + 1] = k
  end
  sort(numbers)
  sort(words)
  local n = #numbers
  for i = 1, #words do numbers[n + i] = words[i] end
  n = #numbers
  if t[true] ~= nil then numbers[n + 1] = true n = n + 1 end
  if t[false] ~= nil then numbers[n + 1] = false end
  local i = 0
  return function()
    local k
    repeat
      i = i + 1
      k = numbers[i]
    until k == nil or t[k] ~= nil
    if k ~= nil then return k, t[k] end
  end
end
_G.tostring = function(v)
  local t = type(v)
  return (t == 'table' or t == 'function') and t or tostring(v)
end
`;
/** Everything the code may use. What isn't here is taken out: it could read the clock, or keep a loop from being stopped. */
const KEPT = ['assert', 'error', 'hold', 'ipairs', 'look', 'math', 'pairs', 'select', 'tonumber', 'tostring', 'type', 'wait'];

export interface Fault {
  /** `busy` never waits, `memory` takes too much, `seconds`, `key` and `eye` can't be waited for, held or looked through, `unknown` is a name nothing has, `letters` are some Lua doesn't know, and `lua` is anything else it says. */
  why: 'busy' | 'memory' | 'seconds' | 'key' | 'eye' | 'unknown' | 'letters' | 'lua';
  line: number | null;
  /** The key, the eye or the name that isn't there, or Lua's own words. */
  what: string;
}

/** A machine's code on its way through. */
export interface Script {
  /** Goes on up to the first wait that isn't over in `seconds`. Every change of keys goes to `hold`, in order. `look` tells how far an eye sees. */
  run(seconds: number, hold: (keys: string[]) => void, look?: (eye: number) => number): void;
  readonly fault: Fault | null;
  readonly done: boolean;
  close(): void;
}

export interface Lua {
  /** With the keys and the numbers of the eyes that the machine has, as the player knows them. */
  start(code: string, keys: readonly string[], eyes?: readonly number[]): Script;
}

/** Fetches Lua, which is only needed once a machine has code. `uri` is where its wasm is; under Node it finds its own. */
export async function loadLua(uri?: string): Promise<Lua> {
  const lua = await new LuaFactory(uri).getLuaModule();
  return {
    start(code, keys, eyes = []) {
      const engine = new LuaEngine(lua, { openStandardLibs: false, injectObjects: false, enableProxy: false, traceAllocations: true });
      const { global } = engine;
      for (const library of [LuaLibraries.Base, LuaLibraries.Coroutine, LuaLibraries.Table, LuaLibraries.Math]) global.loadLibrary(library);
      engine.doStringSync(PRELUDE);
      engine.doStringSync(`local all, kept = _G, {} math.random, math.randomseed = nil, nil for _, k in ipairs({'${KEPT.join("','")}'}) do kept[k] = true end for k in next, all do if not kept[k] then all[k] = nil end end`);
      global.setMemoryMax(MOST_BYTES);

      const thread = global.newThread();
      const L = thread.address;
      /** How many values it is given back when it goes on. */
      let answers = 0;
      let [counts, thought, last, due, fault, done, closed] = [0, 0, 0, 0, null as Fault | null, false, false];
      // Yielding from the hook leaves the code no way to catch it and go on.
      const hook = lua.module.addFunction((at: number) => {
        lua.lua_yieldk(at, 0, 0, null);
      }, 'vii');
      lua.lua_sethook(L, hook, LuaEventMasks.Count, COUNTED);

      const fail = (why: Fault['why'], line: number | null, what = ''): void => {
        fault = { why, line, what };
        done = true;
      };
      /** Lua puts the line in front of what it says. */
      const failed = (result: LuaReturn): void => {
        if (result === LuaReturn.ErrorMem) return fail('memory', null);
        const said = lua.lua_type(L, -1) === LuaType.String ? lua.lua_tolstring(L, -1, null) : '';
        const [, line, what] = /^code:(\d+): ([^]*)$/.exec(said.replace(" to '?'", '')) ?? [null, null, said];
        if (/near '<\\\d+>'$/.test(what!)) return fail('letters', line ? Number(line) : null);
        const unknown = /^attempt to (?:call|index) a nil value \(global '(.+)'\)$/.exec(what!);
        fail(unknown ? 'unknown' : 'lua', line ? Number(line) : null, (unknown?.[1] ?? what!).slice(0, 200));
      };
      /** The line it is at, in the code itself and not in what is wrapped round it. */
      const line = (): number | null => {
        // The code is over, and Lua gives up altogether when there is no room left for these words.
        global.setMemoryMax(undefined);
        for (let out = 0; out < 8; out++) {
          lua.luaL_where(L, out);
          const at = /^code:(\d+):/.exec(lua.lua_tolstring(L, -1, null));
          lua.lua_pop(L, 1);
          if (at) return Number(at[1]);
        }
        return null;
      };

      const bytes = lua.module.lengthBytesUTF8(code);
      const text = lua.module._malloc(bytes + 1);
      lua.module.stringToUTF8(code, text, bytes + 1);
      // As text only: Lua trusts code that is compiled already.
      const read = lua.luaL_loadbufferx(L, text, bytes, '=code', 't');
      lua.module._free(text);
      if (read !== LuaReturn.Ok) failed(read);

      /** Goes on to the next time it asks for something, or has gone on for so many instructions. */
      const go = (hold: (keys: string[]) => void, look: (eye: number) => number): void => {
        const { result, resultCount } = thread.resume(answers);
        answers = 0;
        if (result === LuaReturn.Ok) done = true;
        else if (result !== LuaReturn.Yield) failed(result);
        else if (resultCount === 0) {
          if (++counts >= MOST_COUNTS) fail('busy', line());
        } else {
          const first = lua.lua_gettop(L) - resultCount + 1;
          const asked = lua.lua_tolstring(L, first, null);
          let seen: number | null = null;
          if (asked === 'look') {
            const known = lua.lua_type(L, first + 1) === LuaType.Number;
            const number = known ? lua.lua_tonumberx(L, first + 1, null) : NaN;
            if (eyes.includes(number)) seen = look(number);
            else fail('eye', line(), known ? String(number) : '');
          } else if (asked === 'wait') {
            const known = lua.lua_type(L, first + 1) === LuaType.Number;
            const wait = known ? lua.lua_tonumberx(L, first + 1, null) : NaN;
            // One worked out from what an eye sees may come to nothing, and is still a wait: it lasts to the next step.
            if (wait >= 0) due = Math.max(due + wait, wait < SHORTEST ? last + SHORTEST : 0);
            else fail('seconds', line());
          } else {
            const held: string[] = [];
            for (let i = first + 1; i < first + resultCount && !done; i++) {
              const key = lua.lua_type(L, i) === LuaType.String ? lua.lua_tolstring(L, i, null).toUpperCase() : '';
              if (keys.includes(key)) held.push(key);
              else fail('key', line(), key.slice(0, 20));
            }
            if (!done) hold(held);
          }
          if (!done) lua.lua_settop(L, first - 1);
          if (seen !== null) {
            lua.lua_pushnumber(L, seen);
            answers = 1;
          }
        }
      };

      return {
        run(seconds, hold, look = () => 0) {
          counts = Math.max(0, counts - (seconds - last) * COUNTS_BACK);
          thought = Math.max(0, thought - (seconds - last) * THOUGHT_BACK);
          last = seconds;
          for (let asks = 0; !done && due <= seconds; asks++) {
            if (asks >= MOST_ASKS) return fail('busy', line());
            const start = performance.now();
            try {
              go(hold, look);
            } catch {
              // Lua itself gave up. Whoever runs the code must be able to go on.
              fail('memory', null);
            }
            thought += performance.now() - start;
            if (!done && thought > MOST_THOUGHT) fail('busy', null);
          }
        },
        get fault() {
          return fault;
        },
        get done() {
          return done;
        },
        close() {
          if (closed) return;
          closed = done = true;
          global.setMemoryMax(undefined);
          global.close();
          lua.module.removeFunction(hook);
        },
      };
    },
  };
}
