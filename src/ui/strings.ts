import type { Blueprint } from '../sim/blueprint';
import { batteries, chassis, heatsinks, motors, wheels } from '../sim/parts';
import { bridge } from '../sim/hill';
import type { Report } from '../sim/run';

/** Every word the player reads. */
export const text = {
  parts: { chassis: '차체', battery: '배터리', motor: '모터', gear: '기어', wheels: '바퀴', heatsink: '방열판' },
  options: {
    chassis: { light: '가벼운 차체', long: '긴 차체' },
    battery: { small: '작은 배터리', medium: '중간 배터리', large: '큰 배터리' },
    motor: { small: '작은 모터', medium: '중간 모터', large: '큰 모터' },
    wheels: { road: '도로용', trail: '산길용', mud: '진흙용' },
    heatsink: { none: '없음', fins: '작은 방열판', tower: '큰 방열판' },
  },
  mount: { label: '배터리 위치', rear: '뒤', middle: '가운데', front: '앞' },
  gearEnds: { fast: '빠르게', strong: '힘세게' },
  start: '셔터 올리기',
  pedal: '밟기',
  pedalHint: '스페이스를 누르고 있어도 돼요',
  tow: '견인하기',
  back: '차고로 돌아가기',
  road: '거리',
  temp: '모터 온도',
  charge: '배터리',
  weight: (kg: number) => `전체 무게 ${kg}kg, 다리는 ${bridge.maxMass}kg까지`,
  metres: (m: number) => `${Math.max(0, Math.floor(m))}m`,
  degrees: (t: number) => `${Math.round(t)}도`,
  percent: (p: number) => `${Math.ceil(p * 100)}%`,
  newtons: (n: number) => `${Math.round(n / 10) * 10}N`,
  forces: { needed: '오르는 데 필요한 힘', motor: '모터가 미는 힘', grip: '타이어가 버티는 힘' },
  fromGarage: '차고',
  limit: (t: number) => `${t}도에서 타요`,
  noWebgl: '이 브라우저에서는 3D 화면을 열 수 없어요. 다른 브라우저로 열어 주세요.',
  badBlueprint: '링크에 담긴 설계도를 읽을 수 없어서 기본 차를 꺼내 왔어요.',
};

/** The numbers behind the chosen part. */
export const spec = {
  chassis: (b: Blueprint) => `${chassis[b.chassis].mass}kg, 앞뒤 바퀴 사이 ${chassis[b.chassis].wheelbase}m`,
  battery: (b: Blueprint) => `${batteries[b.battery].volts}V, ${batteries[b.battery].mass}kg`,
  motor: (b: Blueprint) => `${motors[b.motor].mass}kg, ${motors[b.motor].maxTemp}도까지`,
  gear: (b: Blueprint) => `모터 ${b.gear}번에 바퀴 1번`,
  wheels: (b: Blueprint) => `접지력 ${wheels[b.wheels].grip}, 개당 ${wheels[b.wheels].mass}kg`,
  heatsink: (b: Blueprint) => (b.heatsink === 'none' ? '모터가 스스로 식어요' : `${heatsinks[b.heatsink].mass}kg`),
};

export function verdict(r: Report): { title: string; why: string } {
  const at = text.metres(r.road);
  switch (r.outcome) {
    case 'summit':
      return { title: '언덕을 넘었어요', why: `${r.seconds.toFixed(1)}초 걸렸고, 모터는 ${text.degrees(r.peakTemp)}까지 올라갔어요.` };
    case 'burnt':
      return {
        title: `${at}에서 모터가 탔어요`,
        why: r.standing
          ? '차가 거의 멈춘 채로 전류만 흘렀어요. 못 도는 모터는 전류를 전부 열로 바꿔요.'
          : '모터가 힘들수록 전류를 더 먹고, 전류가 셀수록 빨리 뜨거워져요.',
      };
    case 'slipped':
      return { title: `${at}에서 바퀴가 헛돌았어요`, why: '모터 힘은 남았는데 타이어가 땅을 붙잡지 못했어요. 뒷바퀴에 실린 무게만큼만 버텨요.' };
    case 'stalled':
      return { title: `${at}에서 힘이 모자랐어요`, why: '모터가 끝까지 밀었지만 이 경사를 이기지 못했어요.' };
    case 'flipped':
      return { title: `${at}에서 뒤로 넘어갔어요`, why: '무게가 뒤에 몰린 채로 뒷바퀴가 세게 밀면 앞이 들려요.' };
    case 'bridge':
      return { title: '나무다리가 무너졌어요', why: `차는 ${r.mass}kg인데 다리는 ${bridge.maxMass}kg까지만 버텨요.` };
    case 'empty':
      return { title: `${at}에서 배터리가 떨어졌어요`, why: '전류를 많이 먹는 차일수록 배터리가 빨리 비어요.' };
  }
}
