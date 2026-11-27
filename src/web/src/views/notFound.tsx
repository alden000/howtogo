/** 2.0 X1 Not found (any unknown path): calm state panel, hero 回到首页 (→ `/`, replace). Back → browser history. */
import { useServices } from '../context';
import { useC20 } from '../i18n/other20';
import { StatePanel } from '../ui/kit';
import { Button } from '../ui/button';

export function NotFound() {
  const { router } = useServices();
  const c = useC20();
  return (
    <main class="scroll c-page c-nf" data-testid="not-found" data-screen="X1">
      <h1 class="sr">{c('nf_t')}</h1>
      <StatePanel id="not-found" icon="info" title={c('nf_t')} body={c('nf_b')} quiet>
        <Button variant="hero" testid="not-found-home" onClick={() => router.navigate('/', { replace: true })}>
          {c('nf_home')}
        </Button>
      </StatePanel>
    </main>
  );
}
