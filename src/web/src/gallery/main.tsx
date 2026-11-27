/**
 * 2.0 components gallery — DEV / E2E ONLY (not an app route; left out of release builds, see vite.config.ts).
 * Every shared ui/ component with fixture data, for the dev-e2e Docker baselines (e2e/gallery-20.spec.ts) and for
 * the screen rounds to see the parts. Flags: ?g=<group> (one group) &theme=light|dark &ts=small|normal|large|xlarge|xxlarge &lang=zh|en
 * The data below is synthetic (shapes of the engine's view models), never fetched.
 */
import '../styles/fonts.css';
import '../styles/tokens.css';
import '../styles/app.css';
import '../styles/ui.css';
import './gallery.css';
import { render, type ComponentChildren } from 'preact';
import type { BusStopSign, StationSign } from '@howtogo/shared/signs';
import type { UiLang } from '../state/store';
import { IconSprite } from '../ui/icons';
import { Button } from '../ui/button';
import { TopBar, RoundButton } from '../ui/topbar';
import { Dock } from '../ui/dock';
import { Row } from '../ui/row';
import { BusNo, LineTag, PlacePlate } from '../ui/plate';
import { SignCard } from '../ui/signCard';
import { StepCard } from '../ui/stepCard';
import { RouteTimeline, type TimelineLeg } from '../ui/timeline';
import { AnswerCard } from '../ui/answerCard';
import { HelpButton, HelpButtons } from '../ui/helpButtons';
import { SheetFrame } from '../ui/sheet';
import { Banner } from '../ui/banner';
import { CompassArrow } from '../ui/compass';

const q = new URLSearchParams(location.search);
const lang: UiLang = q.get('lang') === 'en' ? 'en' : 'zh';
const root = document.documentElement;
root.dataset.theme = q.get('theme') === 'dark' ? 'dark' : 'light';
root.dataset.textSize = q.get('ts') ?? 'normal';
root.lang = lang === 'zh' ? 'zh-CN' : 'en';
const only = q.get('g');
const noop = () => {};

const NS = { code: 'NS', colorToken: 'line-ns' };
const CC = { code: 'CC', colorToken: 'line-cc' };
const poleFull: BusStopSign = { kind: 'bus_stop', role: 'board', name: 'Toa Payoh Int', nameSource: 'lta', code: '52009', services: ['8', '26', '31', '73', '139', '145', '232', '238', '410W'], highlight: '139' };
const poleOwn: BusStopSign = { kind: 'bus_stop', role: 'board', name: 'Blk 79', nameSource: 'onemap', code: '52071', highlight: '139' };
const platform: StationSign = { kind: 'station', role: 'board', en: 'Novena', zh: '诺维娜', codes: ['NS20'], code: 'NS20', lines: [NS], rideLine: NS };
const exit: StationSign = { kind: 'station', role: 'alight', en: 'Novena', zh: '诺维娜', codes: ['NS20'], lines: [NS], exit: { code: 'B', source: 'onemap' } };
const noExit: StationSign = { kind: 'station', role: 'alight', en: 'Novena', codes: ['NS20'], lines: [NS] };
const legs: TimelineLeg[] = [
  { kind: 'walk', minutes: 4, to: 'Blk 79' },
  { kind: 'bus', bus: '139', stops: 6 },
  { kind: 'walk', minutes: 1 },
];
const trainLegs: TimelineLeg[] = [
  { kind: 'walk', minutes: 6 },
  { kind: 'train', line: NS, name: lang === 'zh' ? '南北线' : 'North-South Line', towards: 'Marina South Pier', stops: 3 },
  { kind: 'change', at: 'Newton', line: { code: 'DT', colorToken: 'line-dt' }, name: lang === 'zh' ? '滨海市区线' : 'Downtown Line' },
];
const ttsh = { zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', area: 'NOVENA', postal: '308433' };

function G({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  if (only && only !== id) return null;
  return (
    <section class="galg" data-testid={`gal-${id}`}>
      <h2 class="galh">{title}</h2>
      {children}
    </section>
  );
}

function Gallery() {
  return (
    <main class="gal">
      <IconSprite />
      <G id="buttons" title="Button · TopBar · Banner">
        <Button variant="hero" icon="check">
          {lang === 'zh' ? '对，去这里' : 'Yes, go here'}
        </Button>
        <Button variant="primary">{lang === 'zh' ? '开始' : 'Start'}</Button>
        <Button variant="sec">{lang === 'zh' ? '不是，看下一个' : 'No, show the next one'}</Button>
        <Button variant="quiet">{lang === 'zh' ? '看看别的路' : 'See other ways'}</Button>
        <Button variant="ink">{lang === 'zh' ? '帮忙' : 'Help'}</Button>
        <Button variant="jade" icon="phone">
          {lang === 'zh' ? '打给美玲' : 'Call Mei Ling'}
        </Button>
        <Button variant="again" hero icon="speaker">
          {lang === 'zh' ? '再说一遍' : 'Say it again'}
        </Button>
        <Button variant="primary" icon="search" why={lang === 'zh' ? '需要网络' : 'Needs internet'}>
          {lang === 'zh' ? '找地方' : 'Find a place'}
        </Button>
        <TopBar lang={lang} onBack={noop} onHelp={noop} />
        <TopBar lang={lang} onHelp={noop} onEnd={noop}>
          <RoundButton icon="speaker" label={lang === 'zh' ? '关掉声音' : 'Mute'} onClick={noop} />
        </TopBar>
        <Banner lang={lang} tone="dis" icon="info" text={lang === 'zh' ? '南北线有延误，我们帮你避开了。' : 'The North-South Line is delayed, so we avoided it.'} strong={lang === 'zh' ? '南北线有延误' : 'delayed'} action={{ label: lang === 'zh' ? '看详情' : 'Details', onClick: noop }} />
        <Banner lang={lang} tone="upd" icon="refresh" text={lang === 'zh' ? '有新版本，关掉再打开就好。' : 'A new version is ready: close and reopen.'} onClose={noop} />
        <Banner lang={lang} tone="ok" icon="check" text={lang === 'zh' ? '继续刚才的行程。' : 'Carrying on with your trip.'} />
        <Banner lang={lang} tone="sample" icon="info" text={lang === 'zh' ? '现在是示范模式，路线不是真的。' : 'This is sample mode; routes are not real.'} />
      </G>
      <G id="plates" title="PlacePlate · Row · BusNo · LineTag">
        <PlacePlate lang={lang} {...ttsh} />
        <PlacePlate lang={lang} en="Blk 79 Toa Payoh Central" postal="310079" />
        <PlacePlate lang={lang} zh="大巴窑巴士转换站" en="Toa Payoh Int" stopCode="52009" />
        <PlacePlate lang={lang} zh="诺维娜" en="Novena" stations={[NS]} />
        <PlacePlate lang={lang} variant="answer" {...ttsh} />
        <PlacePlate lang={lang} variant="title" tag="h1" zh={ttsh.zh} en={ttsh.en} />
        <PlacePlate lang={lang} variant="sun" zh={ttsh.zh} en={ttsh.en} />
        <Row icon="home" tone="primary" name={lang === 'zh' ? '回家' : 'Home'} sub="Blk 79 Toa Payoh Central" onClick={noop} />
        <Row icon="clinic" tone="jade" name={<PlacePlate lang={lang} {...ttsh} tag="span" />} onClick={noop} />
        <p class="galp">
          <BusNo n="139" /> <LineTag line={NS} /> <LineTag line={CC} lit />
        </p>
      </G>
      <G id="signs" title="SignCard: pole · own service · platform · exit · change · dest · missing">
        <div class="galtint k-walk">
          <SignCard kind="pole" lang={lang} sign={poleFull} />
          <SignCard kind="pole" lang={lang} sign={poleOwn} />
          <SignCard kind="platform" lang={lang} sign={platform} towards="HarbourFront" lineName={lang === 'zh' ? '南北线' : 'North-South Line'} />
          <SignCard kind="exit" lang={lang} sign={exit} text="Tan Tock Seng Hospital" />
          <SignCard kind="change" lang={lang} from={{ ...NS, name: lang === 'zh' ? '南北线' : 'North-South Line' }} to={{ ...CC, name: 'Circle Line' }} towards="HarbourFront" />
          <SignCard kind="dest" lang={lang} zh={ttsh.zh} en={ttsh.en} />
          <p class="galp" data-testid="gal-missing">
            {lang === 'zh' ? '（没有出口资料：不画牌子）' : '(no exit data: no card)'}
            <SignCard kind="exit" lang={lang} sign={noExit} />
          </p>
        </div>
      </G>
      <G id="step" title="StepCard: walk · ride · get-off-next">
        <div class="galstep">
          <StepCard
            lang={lang}
            kind="walk"
            n={1}
            total={4}
            arrive="11:56"
            onStepNo={noop}
            instruction={lang === 'zh' ? '走到这个巴士站' : 'Walk to this bus stop'}
            instructionShort={lang === 'zh' ? '走到巴士站' : 'Walk to the stop'}
            distance={lang === 'zh' ? <>还有 <span class="nb">120 米</span><span class="x-big"> · <span class="nb">2 分钟</span></span></> : <><span class="nb">120 m</span> to go<span class="x-big"> · <span class="nb">2 min</span></span></>}
            heading={<CompassArrow lang={lang} heading={20} bearing={65} reliable />}
            onAgain={noop}
            onPrev={noop}
            onNext={noop}
            onPocket={noop}
          >
            <SignCard kind="pole" lang={lang} sign={poleFull} />
          </StepCard>
        </div>
        <div class="galstep">
          <StepCard lang={lang} kind="ride-bus" n={3} total={4} instruction={lang === 'zh' ? '坐着就好' : 'Just sit back'} distance={lang === 'zh' ? <>还有 <span class="nb">4 站</span></> : <><span class="nb">4 stops</span> to go</>} count onAgain={noop} action={<Button variant="sec">{lang === 'zh' ? '我下车了' : "I'm off the bus"}</Button>} />
        </div>
        <div class="galstep">
          <StepCard lang={lang} kind="get-off-next" n={3} total={4} instruction={lang === 'zh' ? '下一站下车' : 'Get off at the next stop'} onAgain={noop}>
            <SignCard kind="dest" lang={lang} zh={ttsh.zh} en={ttsh.en} lead={false} />
          </StepCard>
        </div>
        <p class="galp" data-testid="gal-nocompass">
          {lang === 'zh' ? '（指南针不可靠：不显示）' : '(compass unreliable: hidden)'}
          <CompassArrow lang={lang} heading={20} bearing={65} reliable={false} />
        </p>
      </G>
      <G id="route" title="RouteTimeline · AnswerCard">
        <div class="galcard">
          <RouteTimeline lang={lang} legs={legs} />
        </div>
        <div class="galcard">
          <RouteTimeline lang={lang} legs={trainLegs} testid="timeline-train" />
        </div>
        <h1 class="galh" id="isit">
          {lang === 'zh' ? '是这里吗？' : 'Is it this place?'}
        </h1>
        <AnswerCard lang={lang} labelledBy="isit" place={ttsh} icon="clinic" onYes={noop} onNo={noop} more={2} onMore={noop} />
        <AnswerCard lang={lang} place={{ zh: '宏茂桥 Blk 715', en: 'Blk 715 Ang Mo Kio Ave 6' }} icon="home" tone="primary" />
      </G>
      <G id="help" title="HelpButtons · Sheet · Dock">
        <div class="galsheet">
          <SheetFrame id="galhelp" inline title={lang === 'zh' ? '需要帮忙吗？' : 'Need help?'} closeLabel={lang === 'zh' ? '关上' : 'Close'} onClose={noop}>
            <HelpButtons>
              <HelpButton kind="call" label={lang === 'zh' ? '打给美玲' : 'Call Mei Ling'} ariaLabel={lang === 'zh' ? '打给美玲，女儿，一按就打' : 'Call Mei Ling, daughter'} onClick={noop} />
              <HelpButton kind="plain" icon="car" label={lang === 'zh' ? '给司机看地址' : 'Show a driver'} onClick={noop} />
              <HelpButton kind="plain" icon="pin" label={lang === 'zh' ? '我在哪里' : 'Where am I'} onClick={noop} />
              <HelpButton kind="more" label={lang === 'zh' ? '更多帮忙' : 'More help'} onClick={noop} />
              <HelpButton kind="e995" label={lang === 'zh' ? '紧急情况 995' : 'Emergency 995'} onClick={noop} />
            </HelpButtons>
          </SheetFrame>
        </div>
        <div class="galdock">
          <Dock>
            <Button variant="hero">{lang === 'zh' ? '就走这条' : 'Take this way'}</Button>
          </Dock>
        </div>
      </G>
    </main>
  );
}

render(<Gallery />, document.getElementById('gallery')!);
