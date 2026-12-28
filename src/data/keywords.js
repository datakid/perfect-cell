export const KEYWORDS = [
  ['Goal', [
    ['maximize', 'line', 'maximize ', 'maximize 3 x', 'Largest value'],
    ['minimize', 'line', 'minimize ', 'minimize 3 x', 'Smallest value'],
    ['by changing', 'op', 'by changing', 'maximize 9 - x^2 by changing x', 'Input the solver may move']
  ]],
  ['Unknown', [
    ['= ?', 'rule', '= ?', 'x = ?', 'Value to work out'],
    ['find', 'line', 'find ', 'find x, y', 'Several values to work out'],
    ['is whole', 'rule', 'is whole', 'x is whole', 'No fractions'],
    ['in {…}', 'rule', 'in {‹1, 2, 5›}', 'x in {1, 2, 5}', 'One of the listed values']
  ]],
  ['Limit', [
    ['at least', 'rule', 'at least ‹10›', 'x at least 10', 'Same as >='],
    ['at most', 'rule', 'at most ‹10›', 'x at most 10', 'Same as <='],
    ['more than', 'rule', 'more than ‹10›', 'x more than 10', 'Same as >'],
    ['less than', 'rule', 'less than ‹10›', 'x less than 10', 'Same as <'],
    ['between', 'rule', 'between ‹0› and 10', 'size between 0 and 10', 'Both ends included'],
    ['equals', 'rule', 'equals ‹10›', 'x equals 10', 'Same as =']
  ]],
  ['Math', [
    ['plus', 'op', 'plus', 'a = 2 plus 3', 'Same as +'],
    ['minus', 'op', 'minus', 'a = 5 minus 3', 'Same as -'],
    ['times', 'op', 'times', 'a = 2 times 3', 'Same as *'],
    ['divided by', 'op', 'divided by', 'a = 6 divided by 3', 'Same as /'],
    ['squared', 'word', 'squared', 'a = 3 squared', 'Same as ^2'],
    ['cubed', 'word', 'cubed', 'a = 3 cubed', 'Same as ^3'],
    ['%', 'tight', '%', 'rate = 6.5%', 'Percent'],
    ['% of', 'tight', '% of ', 'tax = 20% of 50', 'Share of a value'],
    ['pi', 'word', 'pi', 'a = 2 * pi', '3.14159…'],
    ['e', 'word', 'e', 'a = 2 * e', '2.71828…']
  ]],
  ['Logic', [
    ['if then else', 'word', 'if ‹x > 5› then 1 else 0', 'fee = if 8 > 5 then 1 else 0', 'One of two values']
  ]],
  ['List', [
    ['[1, 2, 3]', 'word', '[‹1, 2, 3›]', 'costs = [1, 2, 3]', 'List of numbers'],
    ['1..12', 'word', '‹1..12›', 'months = 1..12', 'Every whole number in a range'],
    ['sum', 'fn', 'sum', 'a = sum([1, 2, 3])', 'Total of a list'],
    ['avg', 'fn', 'avg', 'a = avg([1, 2, 3])', 'Average of a list'],
    ['count', 'fn', 'count', 'a = count([1, 2, 3])', 'Length of a list'],
    ['min', 'fn', 'min', 'a = min(4, 7)', 'Smallest of a list or of several values'],
    ['max', 'fn', 'max', 'a = max(4, 7)', 'Largest of a list or of several values']
  ]],
  ['Function', [
    ['sqrt', 'fn', 'sqrt', 'a = sqrt(9)', 'Square root'],
    ['abs', 'fn', 'abs', 'a = abs(-4)', 'Size without sign'],
    ['round', 'fn', 'round', 'a = round(2.6)', 'Nearest whole number'],
    ['floor', 'fn', 'floor', 'a = floor(2.6)', 'Round down'],
    ['ceil', 'fn', 'ceil', 'a = ceil(2.2)', 'Round up'],
    ['sign', 'fn', 'sign', 'a = sign(-4)', '-1, 0 or 1'],
    ['ln', 'fn', 'ln', 'a = ln(5)', 'Natural logarithm'],
    ['log', 'fn', 'log', 'a = log(100)', 'Logarithm to base 10'],
    ['exp', 'fn', 'exp', 'a = exp(2)', 'e to a power'],
    ['sin', 'fn', 'sin', 'a = sin(1)', 'Sine, in radians'],
    ['cos', 'fn', 'cos', 'a = cos(1)', 'Cosine, in radians'],
    ['tan', 'fn', 'tan', 'a = tan(1)', 'Tangent, in radians'],
    ['asin', 'fn', 'asin', 'a = asin(1)', 'Inverse sine'],
    ['acos', 'fn', 'acos', 'a = acos(1)', 'Inverse cosine'],
    ['atan', 'fn', 'atan', 'a = atan(1)', 'Inverse tangent']
  ]],
  ['Unit', [
    ['mm', 'word', 'mm', 'a = 5 mm', 'Millimetre'], ['cm', 'word', 'cm', 'a = 5 cm', 'Centimetre'], ['m', 'word', 'm', 'a = 5 m', 'Metre'], ['km', 'word', 'km', 'a = 5 km', 'Kilometre'],
    ['inch', 'word', 'inch', 'a = 5 inch', 'Inch'], ['ft', 'word', 'ft', 'a = 5 ft', 'Foot'], ['yd', 'word', 'yd', 'a = 5 yd', 'Yard'], ['mi', 'word', 'mi', 'a = 5 mi', 'Mile'],
    ['mg', 'word', 'mg', 'a = 5 mg', 'Milligram'], ['g', 'word', 'g', 'a = 5 g', 'Gram'], ['kg', 'word', 'kg', 'a = 5 kg', 'Kilogram'], ['t', 'word', 't', 'a = 5 t', 'Tonne'],
    ['oz', 'word', 'oz', 'a = 5 oz', 'Ounce'], ['lb', 'word', 'lb', 'a = 5 lb', 'Pound'],
    ['ms', 'word', 'ms', 'a = 5 ms', 'Millisecond'], ['s', 'word', 's', 'a = 5 s', 'Second'], ['min', 'word', 'min', 'a = 5 min', 'Minute'], ['h', 'word', 'h', 'a = 5 h', 'Hour'], ['day', 'word', 'day', 'a = 5 day', 'Day'], ['week', 'word', 'week', 'a = 5 week', 'Week'],
    ['mL', 'word', 'mL', 'a = 5 mL', 'Millilitre'], ['L', 'word', 'L', 'a = 5 L', 'Litre'],
    ['USD', 'word', 'USD', 'a = 5 USD', 'US dollar'], ['EUR', 'word', 'EUR', 'a = 5 EUR', 'Euro'], ['GBP', 'word', 'GBP', 'a = 5 GBP', 'Pound sterling'],
    ['to', 'word', 'to ‹km›', 'a = 5000 m to km', 'Show in another unit']
  ]],
  ['Sheet', [
    ['date', 'word', '‹@today›', 'start = 2026-01-31', 'Year-month-day'],
    ['# note', 'note', '# ', 'a = 5 # a note', 'Text the solver skips'],
    ['tolerance', 'line', 'tolerance ‹1e-9›', 'tolerance 1e-9', 'How closely rules must hold'],
    ['budget', 'line', 'budget ‹1e6›', 'budget 1e6', 'Limit on solver work']
  ]]
];
