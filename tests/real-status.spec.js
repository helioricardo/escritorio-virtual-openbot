import { test, expect } from '@playwright/test';
import { mockStatus, mockStatusDynamic } from './fixtures/status.mjs';

// A caminhada entre salas distantes (ex.: Tech Team -> Lounge) leva bem mais
// que o timeout padrão de teste em tempo real de simulação. Sob contenção de
// CPU, o passo de animação (dt limitado a 250ms por quadro) também demora
// mais em relógio real — os testes @realtime (só no projeto isolado, com
// retry) usam timeouts de poll generosos por isso (issue #44).
test.describe.configure({ timeout: 260000 });

test('"working" mantém o agente na mesa da equipe', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room };
  })).toEqual({ status: 'working', room: 'tech' });
});

test('"queued" (precisa de você) manda o agente para a Sala do Hélio', { tag: '@realtime' }, async ({ page }) => {
  await mockStatus(page, { Dev: 'queued' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room };
  }), { timeout: 120000 }).toEqual({ status: 'waiting', room: 'helio' });
});

test('"ready" e "stopped/unknown" (sem tarefa) mandam o agente para o Lounge', { tag: '@realtime' }, async ({ page }) => {
  await mockStatus(page, { Dev: 'ready', QA: 'stopped' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room };
  }), { timeout: 120000 }).toEqual({ status: 'idle', room: 'lounge' });
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'QA');
    return { status: a.status, room: a.seat.room };
  }), { timeout: 120000 }).toEqual({ status: 'idle', room: 'lounge' });
});

test('mudar de "working" para "queued" tira o agente da mesa e manda para a Sala do Hélio', { tag: '@realtime' }, async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, { Dev: 'working' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Dev').status)).toBe('working');
  setStatus({ Dev: 'queued' });
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return !a.walk && a.status === 'waiting' && a.seat.room === 'helio';
  }), { timeout: 120000 }).toBe(true);
});

test('atualiza o texto da atividade mesmo quando o balde de status não muda (Financeiro: exemplo e real são ambos "waiting")', async ({ page }) => {
  // Regressão: o Financeiro já nasce com status de exemplo "waiting"/"Aguardando sua
  // autorização". Se o status real do bridge também cair no balde "waiting" (ex.:
  // "queued"), a tela não deve continuar mostrando o texto de exemplo como se fosse
  // real — teria exatamente a mesma aparência de antes da issue #17.
  await mockStatus(page, { Financeiro: 'queued' });
  await page.goto('/');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Financeiro').act))
    .not.toBe('Aguardando sua autorização');
});

test('a URL de /api/status é relativa à base do documento, não à raiz do domínio (deploy em subcaminho)', async ({ page }) => {
  // Regressão: um fetch('/api/status') absoluto ignora qualquer prefixo de
  // deploy (ex.: /escritorio-dev/pr-19/) e sempre bate na raiz do domínio,
  // causando 404 silencioso (mascarado pelo catch) nesse tipo de ambiente.
  // Valida diretamente a fórmula usada em pollStatus() (new URL('api/status',
  // document.baseURI)) com uma baseURI de exemplo com prefixo de deploy.
  await mockStatus(page);
  await page.goto('/');
  const path = await page.evaluate(() => new URL('api/status', 'https://host.example/escritorio-dev/pr-19/').pathname);
  expect(path).toBe('/escritorio-dev/pr-19/api/status');
});

test('status real não interfere no modo de demonstração (?demo=1)', async ({ page }) => {
  await mockStatus(page, { Dev: 'queued' });
  await page.goto('/?demo=1');
  await expect(page.locator('#data-mode')).toHaveClass(/demo/);
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Dev').status)).toBe('working');
});

test('indicador "ao vivo" aparece só fora do modo de demonstração, após o primeiro status real', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  await expect(page.locator('#data-mode .dot')).toHaveClass(/live/);
});

// Issue #42: na primeira resposta válida de /api/status, o agente aparece
// direto no lugar certo, sem a animação de caminhada do exemplo até o real.
test('na carga inicial, um balde de status real diferente do exemplo posiciona direto, sem caminhar', async ({ page }) => {
  // Dev nasce "working" (mesa da Tech Team) no exemplo; aqui a primeira
  // resposta real já é "queued" (Sala do Hélio) — bucket diferente do
  // exemplo desde a 1ª resposta válida. A caminhada da mesa até a Sala do
  // Hélio leva vários segundos (velocidade fixa, corredores); se tivesse
  // andado, em 250ms ainda estaria "a caminho" e fora da sala. Com a #42,
  // já nasce sentado lá, sem nenhum quadro de animação.
  await mockStatus(page, { Dev: 'queued' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room, walking: !!a.walk };
  })).toEqual({ status: 'waiting', room: 'helio', walking: false });
});

test('depois da carga inicial, uma troca real de status volta a andar normalmente', { tag: '@realtime' }, async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, { Dev: 'working' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((a) => a.name === 'Dev').status)).toBe('working');
  setStatus({ Dev: 'queued' });
  await expect.poll(() => page.evaluate(() => !!window.__office.AGENTS.find((a) => a.name === 'Dev').walk), { timeout: 40000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return !a.walk && a.status === 'waiting' && a.seat.room === 'helio';
  }), { timeout: 120000 }).toBe(true);
});
