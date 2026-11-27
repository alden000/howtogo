/**
 * 2.0 round A copy for H1 Home (STYLE-GUIDE v2.0 H1). Eager (the Home entry): keep it to the words Home draws.
 * Search, first run, What's new and the Home sheets use the lazy `a20.ts`. zh / en verbatim from the frames.
 */
import { useServices } from '../context';
import { fillText } from '../ui/text';

const zh = {
  voice: '按这里，说你要去哪里',
  voice_sr: '说出要去的地方',
  type: '打字找地方',
  type_hero: '按这里，打出地方名字',
  go_home: '回家',
  home: '家',
  set_home: '设好你的家',
  add_place: '加一个地方',
  add_first: '加一个常去的地方',
  family_setup: '让家人帮我设置',
  edit_places: '改常去的地方',
  hold_sr: '长按可以改',
  me: '我',
  settings: '设置',
  offline: '没有网络，已经存的地方还能看。',
  recent: '最近去过',
  remove_sr: '删掉 {p}',
  sep: '，',
};
export type HomeKey = keyof typeof zh;
const en: Record<HomeKey, string> = {
  voice: 'Tap here and say where you want to go',
  voice_sr: 'Say where you want to go',
  type: 'Type a place',
  type_hero: 'Tap here and type a place name',
  go_home: 'Take me home',
  home: 'Home',
  set_home: 'Set your Home',
  add_place: 'Add a place',
  add_first: 'Add a place you go often',
  family_setup: 'Let family set it up for me',
  edit_places: 'Edit my places',
  hold_sr: 'Press and hold to edit',
  me: 'Me',
  settings: 'Settings',
  offline: 'No internet. Your saved places are still here.',
  recent: 'Recent',
  remove_sr: 'Remove {p}',
  sep: ', ',
};
export const HOME20 = { zh, en };

export const fill = (s: string, p: Record<string, string | number> = {}) => fillText(s, p);

export function useH(): (k: HomeKey, p?: Record<string, string | number>) => string {
  const lang = useServices().store.settings.value.lang === 'en' ? 'en' : 'zh';
  return (k, p) => fill(HOME20[lang][k], p);
}
