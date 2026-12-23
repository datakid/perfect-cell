import { test, eq } from '../lib/t.mjs';
import { verdictLines, annotations, webUrl } from '../../tools/release-check.mjs';

const out = 'noise\nUPGRADE a b\nFAIL TRUTH T1 x\nopen T2 y\nCOMPARE sheets=3 RESULT=PASS\nREVIEW task=none RESULT=FAIL';

test('the verdict keeps failures and result lines only', () => {
  eq(verdictLines(out), ['FAIL TRUTH T1 x', 'open T2 y', 'COMPARE sheets=3 RESULT=PASS', 'REVIEW task=none RESULT=FAIL']);
});

test('a failure or a failed result is an error annotation', () => {
  eq(annotations(verdictLines(out)), ['::error::FAIL TRUTH T1 x', '::notice::COMPARE sheets=3 RESULT=PASS', '::error::REVIEW task=none RESULT=FAIL']);
  eq(annotations(['FAIL 100% slow']), ['::error::FAIL 100%25 slow']);
});

test('the run page is found from either form of remote', () => {
  const want = 'https://github.com/a/b/actions?query=branch%3Arelease-check%2Ftrunk';
  eq(webUrl('https://github.com/a/b.git', 'trunk'), want);
  eq(webUrl('git@github.com:a/b.git', 'trunk'), want);
  eq(webUrl('/tmp/repo', 'trunk'), '');
});
