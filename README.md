# ECGMedia3D

Plataforma web para mostrar trabalhos com modelos 3D animados. Nasceu para a licenciatura em Engenharia de Computação Gráfica e Multimédia (IPVC), mas serve qualquer organização: cada tipo de entidade (escola, hospital, empresa…) tem os seus termos, as suas funções e o seu painel.

Em linha: <https://ecgmedia3d.vercel.app>

**Entidade → Programa → Módulo → Projeto.** Numa escola lê-se *escola → curso → disciplina → projeto*; num hospital, *hospital → departamento → serviço → conteúdo*. Os nomes escolhem-se no painel, em português e em inglês.

## O que faz

- **Site público:** entidades, programas, módulos e projetos, com visualizador 3D, pesquisa em toda a plataforma, português e inglês, tema claro e escuro.
- **Painel único:** o menu de cada pessoa sai das permissões dela. Trabalhos, aprovações, membros, módulos, modelos, termos, tipos de entidade.
- **Aprovações:** quem submete recebe a decisão e, se for o caso, o motivo da rejeição.
- **Criador de vídeo:** cenas com modelos 3D, texto, movimento, estúdios prontos e música, gravadas em MP4 ou GIF no próprio browser. O vídeo pode juntar-se a um trabalho.
- **Notificações e mensagens** em tempo real.
- **Desempenho:** os modelos são otimizados antes do envio, e a qualidade do 3D baixa sozinha num aparelho que não acompanhe.

## Tecnologias

Next.js 16 (App Router), React 19, Tailwind CSS 4, three.js com React Three Fiber, next-intl, Supabase (PostgreSQL, Auth, Storage e Realtime), Mediabunny (vídeo) e glTF Transform (modelos). Publicado na Vercel.

## Instalar

É preciso o [Node.js](https://nodejs.org) 22 ou mais recente e um projeto no [Supabase](https://supabase.com) (o plano grátis chega).

```bash
git clone https://github.com/joaoafonso2004/ECGMedia3D.git
cd ECGMedia3D
npm install
```

### 1. Variáveis de ambiente

Criar o ficheiro `.env.local` na raiz:

| Variável | O que é |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Endereço do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave pública (`anon`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave de serviço. **Só no servidor:** passa por cima das regras de acesso |
| `ASSISTENTE_API_URL`, `ASSISTENTE_API_KEY`, `ASSISTENTE_MODELO` | Opcionais: o assistente do criador de vídeo. Sem elas, não aparece |

As chaves estão no Supabase, em **Project Settings → API**. O `.env.local` nunca vai para o repositório.

### 2. Base de dados

No **SQL Editor** do Supabase, correr primeiro o esquema base (as tabelas iniciais, `01_esquema_base.sql`, que acompanha a entrega do projeto) e depois cada ficheiro de `supabase/migrations/`, pela ordem da tabela. Podem ser corridos mais do que uma vez.

| Ficheiro | O que faz |
|---|---|
| `20261108_notificacoes_tabela.sql` | Tabela das notificações e as suas regras de acesso |
| `20261109_notificacoes_triggers.sql` | Cria as notificações quando o estado de um trabalho muda; tempo real |
| `20261111_aprovacao_seguranca.sql` | Só quem gere pode aprovar ou rejeitar |
| `20261119_pesquisa_unificada.sql` | Pesquisa em toda a plataforma, sem acentos e com tolerância a erros |
| `20261119_terminologia.sql` | Termos por tipo de entidade |
| `20261119_utilizadores_privacidade.sql` | Os visitantes deixam de ver os emails |
| `20261125_cargos_seguranca.sql` | Ninguém dá cargos a si próprio |
| `20261128_tipos_funcoes.sql` | Tipos de entidade, funções, permissões e predefinições |
| `20261129_editor_tipos.sql` | Editor de tipos e de predefinições |
| `20261129_motivo_rejeicao.sql` | Motivo da rejeição, quem decidiu e quando |
| `20261129_trabalhos_autor.sql` | O autor não muda um trabalho pendente nem aprovado |
| `20261201_numero_membro.sql` | Número da pessoa em cada entidade |
| `20261206_armazenamento.sql` | Ficheiros no Supabase Storage |
| `20261213_fim_tipo_utilizador.sql` | Fim da tabela de cargos antiga |
| `20261213_links_do_painel.sql` | As notificações apontam para o painel único |
| `20261214_avisos_traduzidos.sql` | Notificações nos dois idiomas |
| `20261215_capas_estudio.sql` | Capas feitas nos estúdios 3D |
| `20261216_perspetiva_generica.sql` | Termos neutros para qualquer organização |
| `20261217_emails_privados.sql` | Emails privados e procura exata de contas |
| `20261224_video_do_trabalho.sql` | O vídeo junta-se ao trabalho e segue a aprovação |
| `20261225_mensagens.sql` | Mensagens entre as pessoas de uma entidade |

Para guardar na conta os estilos do criador de vídeo, criar ainda em **Storage** um bucket **privado** chamado `presets-video`.

### 3. Primeiro administrador

Criar a conta em `/entrar` e, no SQL Editor, dar-lhe a administração da plataforma:

```sql
insert into administradores_plataforma (id_utilizador)
select u.id_utilizadores from utilizadores u
  join auth.users a on a.id = u.id_utilizadores
 where a.email = 'o-teu-email';
```

As outras pessoas recebem as funções no painel, em **Membros**.

### 4. Correr

```bash
npm run dev      # desenvolvimento, em http://localhost:3000
npm run build    # versão de produção
npm start
```

Para publicar na Vercel, importar o repositório e copiar as mesmas variáveis. No Supabase, em **Authentication → URL Configuration**, juntar os endereços do site, para os links dos emails voltarem ao sítio certo.

## Organização do código

| Pasta | O que tem |
|---|---|
| `src/app/` | As páginas. `[entidade]/…` é o site público, `painel/` é a área com sessão, `api/` são as rotas do servidor |
| `src/components/` | Componentes. `criador-video/`, `mensagens/`, `painel/` e `tipos/` juntam os de cada área |
| `src/lib/` | As regras e as contas, sem interface: é o que os testes cobrem |
| `src/lib/estudios/` | Os estúdios 3D prontos, usados nas capas e nos vídeos |
| `messages/` | Os textos do site, em português e em inglês |
| `supabase/migrations/` | A base de dados: tabelas, funções e regras de acesso |
| `tests/` | Testes automáticos |

## Permissões

- Cada tipo de entidade tem as suas **funções** (por exemplo, administrador, docente e aluno), e cada função tem uma lista de **permissões** e um **âmbito**: a entidade, um programa ou um módulo.
- Uma pessoa pode ter várias funções, em entidades diferentes.
- As regras estão na base de dados (*Row Level Security*). Esconder um botão na interface é só conforto: um pedido feito por fora é recusado na mesma.

## Notificações e mensagens

- As notificações são criadas por *triggers*, por isso funcionam qualquer que seja a página que muda o estado. Sem gestor no módulo, o aviso vai para quem está acima.
- Chegam em tempo real. Se a ligação falhar, o sino consulta a cada 30 segundos até ela voltar.
- As mensagens são entre quem gere e quem é gerido, ou sobre um trabalho. Cada pessoa só lê as suas conversas.

## Testes

```bash
npm test
npm run lint
```

Os testes correm as migrações num PostgreSQL em memória, com os papéis e as regras de acesso do Supabase, e não tocam na base de dados verdadeira. Cobrem as permissões, as aprovações, as notificações, as mensagens, a pesquisa, os idiomas e as contas do criador de vídeo.

## Autoria

Projeto de Projeto e Desenvolvimento, ECGM, IPVC, 2026/27, de João Afonso, com orientação de Pedro Faria e Luís Romero. Continua a versão de 2025/26, feita por outra equipa.
