import { test, expect } from '@playwright/test';
import { computeStatuses } from '../server/status-server.mjs';

test('fase "working" vira status "working"', () => {
  const [status] = computeStatuses([{ name: 'Dev', phase: 'working' }], ['Dev']);
  expect(status).toEqual({ name: 'Dev', status: 'working' });
});

test('fases "blocked" e "restarting" viram "queued"', () => {
  expect(computeStatuses([{ name: 'Tech', phase: 'blocked' }], ['Tech'])).toEqual([{ name: 'Tech', status: 'queued' }]);
  expect(computeStatuses([{ name: 'QA', phase: 'restarting' }], ['QA'])).toEqual([{ name: 'QA', status: 'queued' }]);
});

test('fases "ready" e "idle" viram "ready"', () => {
  expect(computeStatuses([{ name: 'Design', phase: 'ready' }], ['Design'])).toEqual([{ name: 'Design', status: 'ready' }]);
  expect(computeStatuses([{ name: 'Bot', phase: 'idle' }], ['Bot'])).toEqual([{ name: 'Bot', status: 'ready' }]);
});

test('fase "stopped" vira "unknown"', () => {
  const [status] = computeStatuses([{ name: 'Domus', phase: 'stopped' }], ['Domus']);
  expect(status).toEqual({ name: 'Domus', status: 'unknown' });
});

test('agente ausente na resposta do bridge é "unknown"', () => {
  const [status] = computeStatuses([], ['Fantasma']);
  expect(status).toEqual({ name: 'Fantasma', status: 'unknown' });
});

test('fase desconhecida/inesperada cai em "unknown" em vez de quebrar', () => {
  const [status] = computeStatuses([{ name: 'Curador Digital', phase: 'algo-novo' }], ['Curador Digital']);
  expect(status).toEqual({ name: 'Curador Digital', status: 'unknown' });
});

test('mapeia a lista inteira na ordem dos nomes do escritório, ignorando agentes extras do bridge', () => {
  const bridgeAgents = [
    { name: 'DevOps', phase: 'working' },
    { name: 'Outro Agente Não Mapeado', phase: 'working' },
    { name: 'Financeiro', phase: 'idle' },
  ];
  const result = computeStatuses(bridgeAgents, ['Financeiro', 'DevOps']);
  expect(result).toEqual([
    { name: 'Financeiro', status: 'ready' },
    { name: 'DevOps', status: 'working' },
  ]);
});
