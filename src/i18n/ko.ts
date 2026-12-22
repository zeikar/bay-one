import { bridge } from '../sim/hill';
import { axleOf, GEAR_MASS } from '../sim/car';
import { touching } from '../sim/layout';
import { batteries, chassis, heatsinks, motors, wheels } from '../sim/parts';
import type { Placed } from '../sim/blueprint';
import type { Strings } from './types';
import { metres } from './types';

const degrees = (t: number): string => `${Math.round(t)}도`;

export const ko: Strings = {
  parts: { chassis: '차체', wheels: '바퀴', gear: '기어', battery: '배터리', motor: '모터', heatsink: '방열판', wiring: '배터리 연결' },
  options: {
    chassis: { light: '가벼운 차체', long: '긴 차체' },
    wheels: { road: '도로용', trail: '산길용', mud: '진흙용' },
    battery: { small: '작은 것', medium: '중간 것', large: '큰 것' },
    motor: { small: '작은 것', medium: '중간 것', large: '큰 것' },
    heatsink: { fins: '작은 것', tower: '큰 것' },
    wiring: { parallel: '병렬', series: '직렬' },
  },
  partName: (p) => `${{ small: '작은', medium: '중간', large: '큰', fins: '작은', tower: '큰' }[p.size]} ${{ battery: '배터리', motor: '모터', heatsink: '방열판' }[p.part]}`,
  partSpec(p) {
    const part = p as Placed;
    if (part.part === 'battery') return `${batteries[part.size].volts}V, ${batteries[part.size].mass}kg`;
    if (part.part === 'motor') return `${motors[part.size].mass + GEAR_MASS}kg, ${degrees(motors[part.size].maxTemp)}에서 타요`;
    return `${heatsinks[part.size].mass}kg`;
  },
  partHere(p, all) {
    if (p.part === 'motor') return axleOf(p) === 'rear' ? '여기서는 뒷바퀴를 굴려요.' : '여기서는 앞바퀴를 굴려요.';
    if (p.part === 'heatsink') return all.some((o) => o.part === 'motor' && touching(p, o)) ? '맞닿은 모터를 식혀요.' : '모터에 닿아야 식힐 수 있어요.';
    return '';
  },
  chassisSpec: (b) => `${chassis[b.chassis].mass}kg, 앞뒤 바퀴 사이 ${chassis[b.chassis].wheelbase}m`,
  wheelsSpec: (b) => `접지력 ${wheels[b.wheels].grip}, 개당 ${wheels[b.wheels].mass}kg`,
  gearSpec: (b) => `모터 ${b.gear}번에 바퀴 1번`,
  howTo: '부품을 차로 끌어다 놓으세요. 쌓아도 되고, 여러 개 달아도 돼요.',
  noPlace: '딛고 설 자리가 필요해요.',
  full: '더 놓을 자리가 없어요.',
  letGo: '여기서 놓으면 떼어내요.',
  cameOff: (n) => `자리가 없어서 부품 ${n}개를 떼어냈어요. 되돌리기를 누르면 다시 붙어요.`,
  carKeys: '차. 왼쪽과 오른쪽 화살표로 부품을 고르고, Shift와 함께 누르면 옮기고, Delete로 떼어내요.',
  remove: '떼어내기',
  undo: '되돌리기',
  gearEnds: { fast: '빠르게', strong: '힘세게' },
  start: '셔터 올리기',
  pedal: '밟기',
  pedalHint: '스페이스를 누르고 있어도 돼요',
  tow: '견인하기',
  back: '차고로 돌아가기',
  temp: (motor, count) => (count > 1 ? `모터 ${motor}` : '모터 온도'),
  charge: '배터리',
  weight: (kg) => `전체 무게 ${kg}kg, 다리는 ${bridge.maxMass}kg까지`,
  degrees,
  forces: { needed: '오르는 데 필요한 힘', motor: '모터가 미는 힘', grip: '타이어가 버티는 힘' },
  fromGarage: '차고',
  limit: (t) => `${t}도에서 타요`,
  noWebgl: '이 브라우저에서는 3D 화면을 열 수 없어요. 다른 브라우저로 열어 주세요.',
  badBlueprint: '링크에 담긴 설계도를 읽을 수 없어서 기본 차를 꺼내 왔어요.',
  alsoBurnt: (n) => `그 전에 모터 ${n}개가 먼저 탔어요.`,
  verdict(r) {
    const at = metres(r.road);
    switch (r.outcome) {
      case 'summit':
        return { title: '언덕을 넘었어요', why: `${r.seconds.toFixed(1)}초 걸렸고, 모터는 ${degrees(r.peakTemp)}까지 올라갔어요.` };
      case 'burnt':
        return {
          title: r.motors > 1 ? `${at}에서 마지막 모터가 탔어요` : `${at}에서 모터가 탔어요`,
          why: {
            stopped: '모터가 못 도는데 전류만 계속 흘렀어요. 못 도는 모터는 전류를 전부 열로 바꿔요.',
            spinning: '타이어가 먼저 땅을 놓쳤어요. 바퀴만 헛돌고 차는 못 올라가는 동안 모터가 계속 뜨거워졌어요.',
            gripping: '모터가 힘들수록 전류를 더 먹고, 전류가 셀수록 빨리 뜨거워져요.',
          }[r.wheels],
        };
      case 'slipped':
        return { title: `${at}에서 바퀴가 헛돌았어요`, why: '모터 힘은 남았는데 타이어가 땅을 붙잡지 못했어요. 모터가 굴리는 바퀴에 실린 무게만큼만 버텨요.' };
      case 'stalled':
        return { title: `${at}에서 힘이 모자랐어요`, why: '모터가 끝까지 밀었지만 이 경사를 이기지 못했어요.' };
      case 'flipped':
        return { title: `${at}에서 뒤로 넘어갔어요`, why: '무게가 뒤나 위로 쏠린 채로 뒷바퀴가 세게 밀면 앞이 들려요.' };
      case 'bridge':
        return { title: '나무다리가 무너졌어요', why: `차는 ${r.mass}kg인데 다리는 ${bridge.maxMass}kg까지만 버텨요.` };
      case 'dead':
        return { title: '아무 일도 없었어요', why: r.missing === 'motor' ? '차에 모터가 없어요.' : '차에 배터리가 없어요.' };
      case 'empty':
        return { title: `${at}에서 배터리가 떨어졌어요`, why: '전류를 많이 먹는 차일수록 배터리가 빨리 비어요.' };
    }
  },
};
