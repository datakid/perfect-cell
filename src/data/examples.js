export const EX = [
  { n: 'Best price', d: 'Maximize a formula by moving one input', t: '# What price makes the most money?\nprice = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\n\nmaximize profit by changing price' },
  { n: 'Loan I can afford', d: 'Goal seek: hit a target, work backwards', t: '# How big a loan does 1500 a month cover?\nloan = 250000\nrate = 6.5% / 12\nmonths = 30 * 12\npayment = loan * rate / (1 - (1 + rate)^-months)\n\npayment = 1500 by changing loan' },
  { n: 'Workshop mix', d: 'Limited wood and hours, best product mix', t: '# Chairs and tables from limited wood and hours\nchairs = ?\ntables = ?\nprofit = 45 chairs + 80 tables\n\n5 chairs + 20 tables <= 400     # wood\n10 chairs + 15 tables <= 450    # hours\nchairs >= 0\ntables >= 0\nmaximize profit' },
  { n: 'Fence against a wall', d: 'Nonlinear goal with an equation to respect', t: '# 120 m of fence, one side is a wall. Biggest pen?\nwidth = ?\ndepth = ?\nfence = width + 2 depth\narea = width * depth\n\nfence = 120\nwidth >= 0\ndepth >= 0\nmaximize area' },
  { n: 'Two mystery numbers', d: 'Equations with more than one answer', t: '# Two numbers add to 10 and multiply to 21\na + b = 10\na * b = 21' },
  { n: 'Pack the van', d: 'Whole numbers only', t: '# Most value under 40 kg, whole items only\ncrates, barrels, sacks are whole\ncrates between 0 and 4\nbarrels between 0 and 2\nsacks between 0 and 6\n\n9 crates + 13 barrels + 4 sacks <= 40\nmaximize 70 crates + 110 barrels + 28 sacks' },
  { n: 'Plain words', d: 'No symbols at all', t: '# Symbols are optional\nx plus y is 30\nx is at least 2 times y\ny is at least 4\nminimize 3x + 5y' }
];
export const CHIPS = [['maximize …', 'maximize '], ['minimize …', 'minimize '], ['x = ?', ' = ?'], ['between', ' between 0 and 10'], ['at least', ' at least '], ['at most', ' at most '], ['is whole', ' is whole'], ['by changing', ' by changing ']];
