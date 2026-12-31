import { execFileSync } from 'node:child_process'
import { W, L, X, types } from '../src/data.ts'
import { B, C } from '../src/chain.ts'
import { D } from '../src/condiments.ts'
import P from '../src/path.json' with { type: 'json' }

import Q from '../src/chronicle.json' with { type: 'json' }
import N from '../src/nutstore.json' with { type: 'json' }
import reset from '../src/reset.json' with { type: 'json' }
import stations from '../src/stations.json' with { type: 'json' }
import k from '../src/kitchen.json' with { type: 'json' }

const titles = [
  W.title,
  Q.title,
  N.title,
  reset.title,
  B.map,
  C.combo,
  C.pair,
  L.menu,
  X.detail,
  L.crew,
  L.decorateShop,
  X.book,
  X.storybook,
  X.shop,
  L.bag,
  P.garden,
  k.title,
  stations.board.title,
  stations.griddle.title,
  stations.dimsum.title,
  stations.drinks.title,
  L.cat,
  L.accounts,
  L.settings,
  L.importSave,
  P.pick,
  ...types,
  X.table,
  L.cook,
  L.heat,
  P.progress,
  P.banquet,
  P.jobs,
  D.name,
  '0123456789/ ·',
]
execFileSync(
  'python',
  [
    '-m',
    'fontTools.subset',
    'node_modules/@fontsource/ma-shan-zheng/files/ma-shan-zheng-chinese-simplified-400-normal.woff2',
    '--text=' + titles.join(''),
    '--flavor=woff2',
    '--output-file=src/shop.woff2',
  ],
  { stdio: 'inherit' },
)
