# ADR 0003 · Mount read-only do `openbot.db` e internalização do bridge

- Status: infraestrutura e porte do código implementados e verificados (issue #20, PR a confirmar). Pendente apenas o Persistent Storage/bind-mount nos apps Coolify (DevOps, depois do merge desta issue) — ver seção "Pendente" abaixo.
- Data: 2026-12-04.

## Contexto

O `escritorio-virtual-openbot` lê o estado real dos agentes OpenBot através de um serviço de rede próprio, o `ovo-bridge` (`bridge.py`), hospedado no mesmo host onde vive o `openbot.db` (LXC 201, `192.168.86.110:36443`). O bridge não tem dependência de código do projeto de referência OVO (`abewisnu/openbot-virtual-office`) — é código nosso; o nome só reflete que o mesmo serviço também atende o frontend do OVO publicado no Coolify.

Hélio levantou se, em vez de manter essa ponte HTTP, faria mais sentido o `escritorio-virtual-openbot` ler o `openbot.db` diretamente, com a localização do arquivo parametrizada por `.env` — cobrindo tanto quem roda OpenBot e o escritório no mesmo host (aponta direto pro arquivo local) quanto quem precisa montar de outra máquina (aponta pro mount). Decisão final de Hélio (issue #20): "fazer o mount read-only em termos de infra; em termos do nosso projeto, ter um `.env` que aponta para nosso mount e internalizar o bridge."

Isso divide o trabalho em duas responsabilidades distintas:

- **Infra (DevOps)**: tornar o `openbot.db` acessível, somente leitura, pelos hosts Coolify que publicam nossas duas URLs (dev e validação).
- **Arquitetura/app (Dev)**: parar de falar com o bridge por HTTP e passar a ler o arquivo montado direto, via `.env`.

## Restrição técnica encontrada: WAL não é confiável sobre NFS

O `openbot.db` roda em modo WAL (write-ahead logging) — confirmado por `-wal`/`-shm` ativos e crescendo durante o uso normal da plataforma. A documentação do próprio SQLite declara que WAL depende de memória compartilhada (`mmap` sobre o arquivo `-shm`) para coordenar leitores e escritor, e que isso **não funciona de forma confiável sobre filesystem de rede** (NFS, CIFS, etc.) — não é uma questão de desempenho, é risco real de leitura obsoleta ou inconsistente.

Conclusão: não é seguro exportar o arquivo **vivo** do `openbot.db` por NFS e montá-lo direto nos hosts do Coolify. A alternativa adotada foi gerar uma réplica consistente, convertida para modo rollback-journal (um único arquivo, sem `-wal`/`-shm`), e exportar essa réplica em vez do arquivo original.

## Decisão de infraestrutura

1. **Snapshot writer** — serviço systemd (`openbot-snapshot.service`, `Restart=always`) rodando dentro do LXC 201 (mesmo host do `openbot.db` e do bridge atual). A cada 5 segundos, gera um snapshot consistente via `sqlite3.backup()` seguido de `PRAGMA journal_mode=DELETE`, escrevendo em `/srv/openbot-bridge/openbot-snapshot.db` com permissão `644` (legível por qualquer leitor NFS com squash para `nobody`).
2. **Mount read-only no host do `openbot.db`** — `/srv/openbot-bridge` é um bind-mount do host Proxmox (virtus2, `192.168.86.4`) dentro do LXC 201, aplicado via `pct set -mp0`. Exigiu reinício do container (autorizado por Hélio em 2026-12-04), já que bind-mount de LXC não se aplica a contêiner em execução.
3. **Exportação NFS** — o host Proxmox exporta `/srv/openbot-bridge` via NFSv4, restrito por IP a `192.168.86.123` (a VM do Coolify) com `ro,all_squash,anonuid=65534,anongid=65534` — mesma restrição por IP que o `bridge.py` já aplicava, agora em nível de infraestrutura em vez de aplicação.
4. **Mount no host Coolify** — NFS client instalado na VM `192.168.86.123`; montado em `/srv/openbot-bridge` com `ro,soft,timeo=30`, persistido em `/etc/fstab` (`_netdev`) para sobreviver a reinícios da VM.
5. **Verificação ponta a ponta** — confirmado, a partir da própria VM do Coolify, que o arquivo é legível e tem atraso de poucos segundos em relação ao `openbot.db` real.

## Resolução do porte de código (issue #20)

O item 2 abaixo foi implementado: `status-server.mjs` internaliza as mesmas consultas e a mesma lógica de `derivePhase()` que `ovo-bridge/bridge.py` usava (ADR 0001/0002), lendo via `better-sqlite3` em modo `readonly: true`, parametrizado por `OPENBOT_DB_PATH` (`.env.example`). `BRIDGE_URL`/`BRIDGE_TOKEN` e qualquer chamada de rede ao bridge foram removidos do código do app — troca completa, não modo alternativo. Teste unitário cobre as seis fases e agente ausente, com fixture SQLite próprio (`tests/fixtures/openbot-db.mjs`). O `ovo-bridge` em si não foi desligado: continua em produção só para o frontend do OVO, fora do escopo desta issue.

## Pendente (fora do escopo desta issue, decisão/implementação de DevOps)

1. Nos apps Coolify (`escritorio-virtual-openbot-dev-git`, `escritorio-validacao-preview`): adicionar `/srv/openbot-bridge` como Persistent Storage (bind mount) apontando para o path já montado na VM. Sem isso, `OPENBOT_DB_PATH` não encontra o arquivo nesses ambientes publicados.
2. ~~No `status-server.mjs`: internalizar a lógica hoje em `ovo-bridge/bridge.py`~~ — feito, ver "Resolução" acima.
3. Self-host de host único: quem roda OpenBot e o escritório na mesma máquina pode apontar `OPENBOT_DB_PATH` direto para o `openbot.db` local (ou para um snapshot local, pelo mesmo motivo de WAL descrito acima, se preferir não arriscar lock mesmo em leitura local) — sem precisar de NFS.

## Consequência

O `escritorio-virtual-openbot` passa a depender de schema interno do `openbot.db` (tabelas `projection_agents`, `agent_waits`, etc.) em vez de um contrato de rede estável (JSON do bridge) — troca já registrada nas issues #20/#32 como ponto de atenção para futuras mudanças de versão do OpenBot. Em compensação, elimina o salto de rede HTTP e a dependência operacional do bridge como serviço separado para as duas URLs que hoje o consomem.
