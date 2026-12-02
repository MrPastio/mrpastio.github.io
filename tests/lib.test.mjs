import {test} from 'node:test';
import assert from 'node:assert/strict';
import {platformOf, kindOf, parseHubTag, compareVersions, nextVersion, shaFromDigest} from '../scripts/lib.mjs';

test('платформа по имени файла', () => {
    assert.equal(platformOf('Monarch-Setup-0.3.0.101.exe'), 'windows');
    assert.equal(platformOf('manifest.json'), 'aux');
    assert.equal(platformOf('manifest.sig'), 'aux');
    assert.equal(platformOf('SHA256SUMS'), 'aux');
    assert.equal(platformOf('paswidget@mrpastio.zip'), 'linux');
    assert.equal(platformOf('rain-glass@mrpastio.shell-extension.zip'), 'linux');
    assert.equal(platformOf('PowerMeter-1.0-x86_64.AppImage'), 'linux');
    assert.equal(platformOf('game-win64.zip'), 'windows');
    assert.equal(platformOf('app-macos.zip'), 'macos');
    assert.equal(platformOf('app.apk'), 'android');
    assert.equal(platformOf('sources.zip'), 'any');
    // «darwin» внутри слова не считается macOS, «win» внутри слова — не Windows
    assert.equal(platformOf('rainwindow.zip'), 'any');
});

test('вид файла', () => {
    assert.equal(kindOf('a.exe'), 'Установщик');
    assert.equal(kindOf('a.tar.gz'), 'Архив');
    assert.equal(kindOf('a.AppImage'), 'Приложение');
    assert.equal(kindOf('a.sig'), 'Служебный');
});

test('тег общего хранилища', () => {
    const ids = ['rain', 'rain-glass', 'monarch'];
    assert.deepEqual(parseHubTag('rain-glass-v1.2.0', ids), {id: 'rain-glass', version: '1.2.0'});
    assert.deepEqual(parseHubTag('rain-v2', ids), {id: 'rain', version: '2'});
    assert.equal(parseHubTag('v1.0', ids), null);
    assert.equal(parseHubTag('rain-v', ids), null);
});

test('сравнение версий', () => {
    assert.equal(compareVersions('1.2.10', '1.2.9'), 1);
    assert.equal(compareVersions('0.3.0.101', '0.3.0.99'), 1);
    assert.equal(compareVersions('1.0', '1.0.1'), -1);
    assert.equal(compareVersions('1.0', '1.0-beta'), 1);
    assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
});

test('следующая версия', () => {
    assert.equal(nextVersion(''), '1.0.0');
    assert.equal(nextVersion('1.2.3'), '1.2.4');
    assert.equal(nextVersion('0.3.0.101'), '0.3.0.102');
});

test('sha256 из digest', () => {
    const h = 'b0d9b22cec2012fb451519c0a13e0c483606c86aed2d6ee6e1b3d5eef504cc0a';
    assert.equal(shaFromDigest(`sha256:${h}`), h);
    assert.equal(shaFromDigest(null), null);
    assert.equal(shaFromDigest('md5:abc'), null);
});
