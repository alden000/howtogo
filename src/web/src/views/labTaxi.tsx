/**
 * 2.0.4-rc.2 hidden Grab link test page `/lab/taxi` (Director ruling "2.0.4 preview phone check"). Not linked from
 * the UI, noindex, fine in production. Six big (rc.3: variant 6 = booking screen with no destination) numbered buttons, each a different Android Grab link
 * (taxiLinks.ts `GRAB_VARIANTS`, built by the same `grabAndroidHref` the Book with Grab button uses) for one fixed
 * sample trip: Woodlands → Tan Tock Seng Hospital. Real `<a href>` links (not location.href), so Chrome treats each
 * tap as a user navigation. The owner taps each once; the one that opens Grab becomes GRAB_ANDROID_VARIANT.
 */
import { useEffect } from 'preact/hooks';
import { useServices } from '../context';
import { log } from '../log';
import { GRAB_ANDROID_VARIANT, GRAB_VARIANTS, grabAndroidHref, type GrabVariant } from './taxiLinks';

export const LAB_FROM = { lat: 1.4386, lng: 103.8039, address: 'Woodlands' };
export const LAB_TO = { name: 'Tan Tock Seng Hospital', lat: 1.3214, lng: 103.8459 };

const WHAT: Record<GrabVariant, { zh: string; en: string }> = {
  'booking-intent': { zh: '订车页面，填好终点', en: 'Booking screen, drop-off filled (intent)' },
  'booking-intent-pickup': { zh: '订车页面，填好起点和终点', en: 'Booking screen, pick-up + drop-off (intent)' },
  'booking-scheme': { zh: '订车页面，grab:// 链接', en: 'Booking screen, plain grab:// link' },
  'scheme-intent': { zh: '只打开 Grab（grab 链接）', en: 'Open Grab only (grab scheme intent)' },
  launcher: { zh: '只打开 Grab（像按图标）', en: 'Open Grab only (launcher, like the home-screen icon)' },
  'booking-intent-nodest': { zh: '打开 Grab 叫车页（不填目的地）', en: 'Open the Grab booking screen (no destination)' },
};

export const labTaxiLinks = () => GRAB_VARIANTS.map((v, i) => ({ n: i + 1, v, href: grabAndroidHref(v, LAB_TO, LAB_FROM) }));

export function LabTaxi() {
  const { store } = useServices();
  const en = store.settings.value.lang === 'en';
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    log('state:lab-taxi');
    return () => m.remove();
  }, []);
  return (
    <main class="scroll c-lab" data-screen="LAB" lang={en ? 'en' : 'zh-CN'} data-testid="lab-taxi">
      <h1 class="c-title">{en ? 'Grab link test' : 'Grab 链接测试'}</h1>
      <p class="c-lab-trip">
        {en ? 'Sample trip: ' : '示范行程：'}Woodlands (1.4386, 103.8039) → Tan Tock Seng Hospital (1.3214, 103.8459)
      </p>
      <p class="c-cap">
        {en
          ? 'Tap each button once. Write down the number that opens Grab, and whether the destination is filled in.'
          : '每个按钮按一次。记下哪一个号码能打开 Grab，还有终点有没有填好。'}
      </p>
      <ol class="c-lab-list">
        {labTaxiLinks().map((l) => (
          <li key={l.v}>
            <a class="bt sec hero c-lab-bt" href={l.href} data-testid={`lab-grab-${l.n}`} data-variant={l.v} onClick={() => log(`lab:grab-${l.n}`)}>
              <span class="c-lab-n">{l.n}</span>
              <span>{en ? WHAT[l.v].en : WHAT[l.v].zh}</span>
            </a>
            <p class="c-lab-url" data-testid={`lab-url-${l.n}`}>
              {l.href}
            </p>
          </li>
        ))}
      </ol>
      <p class="c-cap" data-testid="lab-current">
        {en ? 'Book with Grab uses now: ' : '“用 Grab 叫车”现在用：'}
        {GRAB_VARIANTS.indexOf(GRAB_ANDROID_VARIANT) + 1}
      </p>
    </main>
  );
}
