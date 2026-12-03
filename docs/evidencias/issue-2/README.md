# Evidências locais — issue #2

Capturas de página inteira em Chromium, com dados locais e sem conexão a serviços de atividade.

- `desktop.png` e `desktop-tech.png`: viewport 1440 × 900 CSS, densidade 1; planta completa e zoom Tech Team.
- `celular.png` e `celular-tech.png`: viewport 390 × 844 CSS, densidade 3; planta completa e zoom Tech Team.
- `desktop-espera.png` e `celular-espera.png`: os mesmos perfis, com a sala de espera selecionada; capturas do viewport.

Para reproduzir, siga o README na raiz, abra o servidor local em Chromium e use os tamanhos acima. Na planta completa, selecione o piso da sala de espera para mostrar seu nome. Os testes Playwright verificam identificação, estados neutros, foco, toque, zoom Tech Team, ausência de rolagem horizontal e resolução física do canvas. As imagens são de dispositivos emulados, não de um aparelho real.

A legibilidade dos nomes no piso e a associação visual com cada personagem no celular precisam de parecer independente do QA. A prévia r3 oferece enquadramentos para a planta completa e Tech Team; zoom de outras salas não foi implementado.
