/**
 * 2.0 shared-component copy (STYLE-GUIDE v2.0 §3). Only the words the shared ui/ components draw themselves
 * (sign-card lead line and SR sentence, step number, plate SR, timeline words, built-in button labels).
 * Screen copy stays in the screen rounds' own i18n files. Short big-text forms use the `_s` suffix (§1.3 rule 4).
 * Frozen with ui/ after the foundation round: changes go through the Director (docs/process/2.0-ui-contract.md).
 */
import type { UiLang } from '../state/store';

const zh = {
  back: '返回',
  help: '帮忙',
  end: '结束',
  close: '关上',
  again: '再说一遍',
  prev: '上一步',
  next: '下一步',
  pocket: '放口袋',
  more_help: '更多帮忙',
  // sign cards (§3.2)
  see: '你会看到这个牌子：',
  see_s: '你会看到：',
  sign_says: '牌子上写着：{text}',
  sign_stop: '车站编号 {code}',
  sign_mybus: '你坐 {n} 号',
  sign_more: '+{n} 辆',
  sign_more_sr: '还有 {n} 辆别的巴士',
  sign_towards: '往 {x} 方向',
  sign_exit: 'Exit {x}',
  sign_exit_sr: '出口 {x}',
  sign_change_sr: '{from}换{to}',
  sign_dest_sr: '到了：{name}',
  // step card (§3.3)
  step_of: '第 {n} 步，共 {total} 步',
  step_arrive: ' · {time} 到',
  // place plate (§3.1)
  plate_postal: '邮区 {d}',
  plate_stop: '车站编号 {d}',
  // answer card (§3.5)
  is_it: '是这里吗？',
  ans_hint: '在 {area}，邮区 {postal}',
  ans_hint_road: '在 {road}，邮区 {postal}',
  ans_more: '还有 {n} 个差不多的地方',
  yes_go: '对，去这里',
  no_next: '不是，看下一个',
  // route timeline (§3.6)
  tl_walk: '走 {m} 分钟',
  tl_walk_to: '走 {m} 分钟到{to}',
  tl_bus: '坐 {bus} 号巴士，{s} 站',
  tl_bus_s: '坐 {bus}，{s} 站',
  tl_train: '坐 {line} {name}，往 {towards} 方向，{s} 站',
  tl_train_nt: '坐 {line} {name}，{s} 站',
  tl_train_s: '坐 {line}，{s} 站',
  tl_change: '在 {at} 换 {line} {name}',
  tl_change_s: '换 {line}',
  tl_then: '，然后',
  // compass (G-walk)
  compass: '朝箭头的方向走',
};

const en: typeof zh = {
  back: 'Back',
  help: 'Help',
  end: 'End',
  close: 'Close',
  again: 'Say it again',
  prev: 'Back a step',
  next: 'Next',
  pocket: 'Pocket',
  more_help: 'More help',
  see: 'Look for this sign:',
  see_s: 'Look for:',
  sign_says: 'The sign says: {text}',
  sign_stop: 'stop {code}',
  sign_mybus: 'your bus is {n}',
  sign_more: '+{n} more',
  sign_more_sr: '{n} other buses',
  sign_towards: 'towards {x}',
  sign_exit: 'Exit {x}',
  sign_exit_sr: 'Exit {x}',
  sign_change_sr: '{from} to {to}',
  sign_dest_sr: 'You are going to: {name}',
  step_of: 'Step {n} of {total}',
  step_arrive: ' · arrive {time}',
  plate_postal: 'postal code {d}',
  plate_stop: 'stop {d}',
  is_it: 'Is it this place?',
  ans_hint: 'In {area}, postal code {postal}',
  ans_hint_road: 'On {road}, postal code {postal}',
  ans_more: '{n} more places like this',
  yes_go: 'Yes, go here',
  no_next: 'No, show the next one',
  tl_walk: 'Walk {m} min',
  tl_walk_to: 'Walk {m} min to {to}',
  tl_bus: 'Bus {bus}, {s} stops',
  tl_bus_s: 'Bus {bus}, {s} stops',
  tl_train: 'Take the {line} {name} towards {towards}, {s} stops',
  tl_train_nt: 'Take the {line} {name}, {s} stops',
  tl_train_s: '{line}, {s} stops',
  tl_change: 'At {at}, change to the {line} {name}',
  tl_change_s: 'Change to {line}',
  tl_then: ', then ',
  compass: 'Walk the way the arrow points',
};

export type V2Key = keyof typeof zh;
const V2: Record<UiLang, Record<V2Key, string>> = { zh, en };

/** Translate a shared-component string and fill `{name}` placeholders. */
export function v2t(lang: UiLang, key: V2Key, params: Record<string, string | number> = {}): string {
  return V2[lang][key].replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Codes and numbers are read digit by digit (§3.1 SR): "52009" → "5 2 0 0 9". */
export const spaced = (s: string) => s.split('').join(' ');
