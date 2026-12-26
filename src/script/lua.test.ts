import { beforeAll, describe, expect, it } from 'vitest';
import type { Fault, Lua } from './lua';
import { loadLua } from './lua';

let lua: Lua;
beforeAll(async () => void (lua = await loadLua()));

/** What a machine with these keys is told to hold in the first seconds, and what went wrong. */
function play(code: string, seconds = 2, keys = ['Q', 'A', 'E', 'D']): { held: string[]; fault: Fault | null; done: boolean } {
  const script = lua.start(code, keys);
  const held: string[] = [];
  for (let i = 0; i < seconds * 240 && !script.done; i++) script.run((i + 0.5) / 240, (now) => held.push(`${i} ${now.join('')}`));
  const { fault, done } = script;
  script.close();
  return { held, fault, done };
}

it('holds keys and waits, to the step', () => {
  expect(play('while true do hold("Q", "e") wait(0.2) hold() wait(0.3) end').held).toEqual(['0 QE', '48 ', '120 QE', '168 ', '240 QE', '288 ', '360 QE', '408 ']);
  expect(play('local function hop(s) hold("Q") wait(s) hold("A") wait(s) end\nfor _, s in ipairs({0.1, 0.5}) do hop(s) end')).toEqual({ held: ['0 Q', '24 A', '48 Q', '168 A'], fault: null, done: true });
  expect(play('local a, b = math.modf(2.5) if a == 2 and b == 0.5 and math.max(1, 3, 2) == 3 and tonumber("10", 2) == 2 and math.pi > 3 then hold("Q") end').held).toEqual(['0 Q']);
  // Many short waits don't add up to a long one.
  expect(play('for i = 1, 500 do wait(0.001) end hold("Q")').held).toEqual(['120 Q']);
  // One that comes to nothing is still a wait.
  expect(play('for i = 1, 300 do wait(0) end hold("Q")').held).toEqual(['300 Q']);
  expect(play('while true do wait(0.00001) end').fault).toBeNull();
});

it.each<[string, string, Fault['why'], number | null, string]>([
  ['a loop that never waits', 'while true do end', 'busy', 1, ''],
  ['one that asks for keys for ever', '\nwhile true do hold("Q") end', 'busy', 2, ''],
  ['one that only does sums', '\nlocal x = 5\nwhile true do x = math.max(-1, math.min(1, x)) end', 'busy', 3, ''],
  ['one that only goes through a table', '\nlocal t = {a = 1, b = 2}\nwhile true do for k in pairs(t) do t[k] = 1 end end', 'busy', 3, ''],
  ['one that keeps going a little too long', 'while true do for i = 1, 2000 do end wait(1 / 240) end', 'busy', 1, ''],
  ['a word that grows and grows', 'local s = "0123456789" while true do s = s .. s end', 'memory', null, ''],
  ['a key the machine has not', '\nhold("Q", "Z")', 'key', 2, 'Z'],
  ['a key without quotes', 'hold(Q)', 'key', 1, ''],
  ['no seconds', 'wait()', 'seconds', 1, ''],
  ['seconds in quotes', 'wait("1")', 'seconds', 1, ''],
  ['seconds that are gone', 'wait(-1)', 'seconds', 1, ''],
  ['seconds that are no number', 'wait(0 / 0)', 'seconds', 1, ''],
  ['a name nothing has', '\n\njump()', 'unknown', 3, 'jump'],
  ['more keys than there are', 'hold("Q", "A", "Q", "A", "Q", "A", "Q", "A", "Q")', 'lua', 1, 'hold takes at most 8 keys'],
  ['Korean outside a note', '-- 앞으로\n앞으로', 'letters', 2, ''],
  ['sums that go wrong', '\nmath.floor("x")', 'lua', 2, 'floor: bad argument #1 (number expected, got string)'],
  ['a slip of the pen', 'for i = 1, 3 do\nhold("Q")', 'lua', 2, "'end' expected (to close 'for' at line 1) near <eof>"],
])('says what is wrong with %s', (_, code, why, line, what) => {
  const { fault, done } = play(code);
  expect(fault).toEqual({ why, line, what });
  expect(done).toBe(true);
});

describe('someone else’s code', () => {
  it.each(['pcall', 'xpcall', 'coroutine', 'setmetatable', 'load', 'loadstring', 'dofile', 'require', 'package', 'io', 'os', 'debug', 'string', 'table', 'next', 'collectgarbage', 'print', 'js', '_G', '_VERSION'])('has no %s', (name) => {
    expect(play(`if ${name} == nil then hold("Q") end`).held).toEqual(['0 Q']);
  });

  it('gets no chance, no address and no order that changes', () => {
    expect(play('if math.random == nil and math.randomseed == nil then hold("Q") end').held).toEqual(['0 Q']);
    expect(play('error(tostring({}) .. tostring(hold))').fault?.what).toBe('tablefunction');
    expect(play('local s = "" for k in pairs({ b = 1, a = 2, [2] = 3, [1] = 4, [true] = 5 }) do s = s .. tostring(k) end error(s)').fault?.what).toBe('12abtrue');
  });

  it('can’t make one instruction last long', () => {
    const long = 'local s = " " for i = 1, 14 do s = s .. s end ';
    const many = (f: string): string => `${long}local function go(n, ...) if n > 0 then return go(n - 1, s, s, s, s, s, s, s, s, ...) end while true do ${f}(...) end end go(20)`;
    expect(play(many('math.max')).fault?.what).toBe('too many numbers at once');
    expect(play(many('hold')).fault?.what).toBe('hold takes at most 8 keys');
    expect(play(`${long}while true do tonumber(s) end`).fault?.what).toBe('too long for a number');
    // Comparing them is part of the language, so there it is the time that ends it.
    const start = performance.now();
    const { fault } = play(`${long}local a, b = s .. "a", s .. "b" while true do for i = 1, 230 do local x = a < b end wait(1 / 240) end`, 60);
    expect([null, 'busy']).toContain(fault?.why ?? null);
    expect(performance.now() - start).toBeLessThan(20_000);
  }, 30_000);

  it('can fill its memory to the last byte without bringing Lua down', () => {
    for (const end of ['wait(-1)', 'hold("Z")', 'while true do end']) {
      for (let n = 1000; n < 6000; n += 97) {
        for (const x of [10, 60, 140]) {
          const { fault } = play(`local a = {} for i = 1, ${n} do a = {a} end local z = 1 .. "${'x'.repeat(x)}" ${end}`, 0.1);
          expect(['memory', 'seconds', 'key', 'busy']).toContain(fault?.why);
        }
      }
    }
    expect(play('hold("Q")').held).toEqual(['0 Q']);
  }, 30_000);

  it('is only read as text', () => {
    expect(play('\x1bLuaT').fault?.what).toContain('binary');
  });

  it('leaves nothing behind for the next run', () => {
    expect(play('hold = nil wait = nil math.floor = nil leftover = 1').fault).toBeNull();
    expect(play('if leftover == nil and math.floor(1.5) == 1 then hold("Q") wait(0.1) end').held).toEqual(['0 Q']);
  });
});

it('is told how far an eye sees, whenever it asks', () => {
  const see = (code: string, eyes = [1, 3]): { held: string[]; fault: Fault | null } => {
    const script = lua.start(code, ['Q'], eyes);
    const held: string[] = [];
    for (let i = 0; i < 240 && !script.done; i++) script.run((i + 0.5) / 240, (now) => held.push(`${i} ${now.join('')}`), (n) => n - i / 240);
    const { fault } = script;
    script.close();
    return { held, fault };
  };
  expect(see('while look(1) > 0.5 do wait(1/240) end hold("Q")')).toEqual({ held: ['120 Q'], fault: null });
  expect(see('if look(3) == 3 and look(3) > look(1) then hold("Q") end').held).toEqual(['0 Q']);
  expect(see('local f = look\nhold("Q")\nf(2)').fault).toEqual({ why: 'eye', line: 3, what: '2' });
  for (const bad of ['look()', 'look("1")', 'look({})', 'look(nil)']) expect(see(bad).fault, bad).toEqual({ why: 'eye', line: 1, what: '' });
  expect(see('look(1)', []).fault).toEqual({ why: 'eye', line: 1, what: '1' });
  expect(see('while look(1) > 0 do end').fault).toMatchObject({ why: 'busy', line: 1 });
});
