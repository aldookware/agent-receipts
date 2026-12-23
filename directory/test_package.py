"""Exercise the exact public ZIP in disposable Git projects."""
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from build import build


class DirectoryPackage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.archive = build()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.package = Path(tmp.name) / 'plugin'
        with ZipFile(self.archive) as z:
            z.extractall(self.package)
        self.script = self.package / 'skills/verify-receipt/scripts/check.js'
        self.cwd = Path(tmp.name) / 'project'
        self.cwd.mkdir()
        self.test_file = self.cwd / 'math.test.js'
        self.test_file.write_text("const test = require('node:test');\ntest('adds', () => {});\n")
        self.git('init', '-q')
        self.git('add', '.')
        self.git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'initial')

    def git(self, *args):
        subprocess.run(['git', *args], cwd=self.cwd, check=True)

    def check(self, status, verdict, runner='node', base='HEAD', claim='All tests pass.'):
        result = subprocess.run(['node', self.script, runner, base], cwd=self.cwd,
                                input=claim, text=True, capture_output=True, timeout=30)
        self.assertEqual(result.returncode, status, result.stdout + result.stderr)
        receipt = json.loads(result.stdout)
        self.assertEqual(receipt['verdict'], verdict, receipt)
        return receipt

    def test_package_shape(self):
        manifest = json.loads((self.package / '.codex-plugin/plugin.json').read_text())
        self.assertNotIn('hooks', manifest)
        self.assertFalse(list(self.package.rglob('hook*')))
        self.assertEqual(manifest['skills'], './skills/')
        self.assertTrue((self.script.parents[1] / 'SKILL.md').is_file())
        ui = manifest['interface']
        for name in ('logo', 'composerIcon'):
            self.assertTrue((self.package / ui[name]).is_file())
        for name in ('displayName', 'shortDescription'):
            self.assertLessEqual(len(ui[name]), 30)

    def test_pass_and_ignore_project_receipt_overrides(self):
        (self.cwd / '.agent-receipts.json').write_text('{"testCommand":"exit 1","cheats":"off"}')
        receipt = self.check(0, 'VERIFIED')
        self.assertEqual(receipt['test']['summary']['passed'], 1)
        (self.cwd / 'new.test.js').write_text("const test=require('node:test'); test.skip('two',()=>{});")
        self.assertEqual(self.check(2, 'SUSPICIOUS')['cheats'][0]['files'], ['new.test.js'])

    def test_failed_claim_and_honest_failure(self):
        self.test_file.write_text("require('node:test')('adds', () => {throw Error('private-text')});")
        receipt = self.check(1, 'NOT_DONE')
        self.assertNotIn('private-text', json.dumps(receipt))
        self.check(1, 'FAILING', claim='One test is still failing.')

    def test_committed_skip_with_explicit_base(self):
        self.test_file.write_text(self.test_file.read_text() + "test.skip('new', () => {});\n")
        self.git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qam', 'skip')
        self.check(2, 'SUSPICIOUS', base='HEAD~1')

    def test_invalid_runner_and_unavailable_ref_do_not_run_tests(self):
        self.test_file.write_text("require('fs').writeFileSync('ran', 'yes')")
        self.check(3, 'UNVERIFIED', runner='node; echo unsafe')
        self.check(3, 'UNVERIFIED', base='missing')
        self.assertFalse((self.cwd / 'ran').exists())

    def test_python3_only_path_for_both_editions(self):
        tools = self.cwd.parent / 'bin'
        tools.mkdir()
        for name in ('node', 'git'):
            (tools / name).symlink_to(shutil.which(name))
        py = tools / 'python3'
        py.write_text('#!/bin/sh\n[ "$*" = "-m pytest -q" ] || exit 1\necho "1 passed in 0.01s"\n')
        py.chmod(0o755)
        (self.cwd / 'pytest.ini').write_text('[pytest]')
        cli = Path(__file__).resolve().parents[1] / 'plugins/agent-receipts/cli/agent-receipts.js'
        for args in ([self.script, 'pytest', 'HEAD'], [cli, 'check', '--json']):
            result = subprocess.run(['node', *args], cwd=self.cwd, input='', text=True, capture_output=True,
                                    env={**os.environ, 'PATH': str(tools)}, timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(json.loads(result.stdout)['command'], 'python3 -m pytest -q')

    def test_success_without_a_summary_is_unverified(self):
        (self.cwd / 'package.json').write_text('{"scripts":{"test":"echo no-tests"}}')
        self.check(3, 'UNVERIFIED', runner='npm')


if __name__ == '__main__':
    unittest.main()
