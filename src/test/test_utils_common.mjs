import {
  MochaQuery as $, assert,
  encodeText, cssRegex,
  createDocFixture, createSelectionDoc,
  GREEN_BMP_B64,
} from "./unittest.mjs";
import sinon from "./lib/sinon-esm.js";
import {NS_HTML, NS_SVG, NS_MATHML} from "../utils/common.mjs";

import * as utils from "../utils/common.mjs";

const $describe = $(describe);
const $it = $(it);

const r = String.raw;

describe('utils/common.mjs', function () {
  afterEach(function () {
    sinon.restore();
  });

  describe('getDeepProp()', function () {
    it('should parse `parts` separated with "." when passing string', function () {
      var target = {prop: 123};
      assert.deepEqual(utils.getDeepProp(target, "prop"), [target, "prop"]);

      var target = {foo: {bar: {baz: 123}}};
      assert.deepEqual(utils.getDeepProp(target, "foo.bar.baz"), [target.foo.bar, "baz"]);

      var target = {foo: {bar: {baz: {"": 123}}}};
      assert.deepEqual(utils.getDeepProp(target, "foo.bar.baz."), [target.foo.bar.baz, ""]);

      var target = [null, {foo: [{bar: 123}]}];
      assert.deepEqual(utils.getDeepProp(target, "1.foo.0.bar"), [target[1].foo[0], "bar"]);

      var target = [null, {foo: [{bar: [123]}]}];
      assert.deepEqual(utils.getDeepProp(target, "1.foo.0.bar.0"), [target[1].foo[0].bar, "0"]);
    });

    it('should handle `parts` when passing string[]', function () {
      var target = {foo: {"bar.baz": 123}};
      assert.deepEqual(utils.getDeepProp(target, ["foo", "bar.baz"]), [target.foo, "bar.baz"]);

      var target = [null, {foo: [{bar: 123}]}];
      assert.deepEqual(utils.getDeepProp(target, ["1", "foo", "0", "bar"]), [target[1].foo[0], "bar"]);

      var target = [null, {foo: [{bar: [123]}]}];
      assert.deepEqual(utils.getDeepProp(target, ["1", "foo", "0", "bar", "0"]), [target[1].foo[0].bar, "0"]);
    });

    it('should safely handle nullish objects', function () {
      var target;
      assert.deepEqual(utils.getDeepProp(target, "foo"), [undefined, "foo"]);

      var target = {};
      assert.deepEqual(utils.getDeepProp(target, "foo.bar"), [undefined, "bar"]);
      assert.deepEqual(utils.getDeepProp(target, "foo.bar.baz"), [undefined, "baz"]);
    });
  });

  describe('invokeMethod()', function () {
    it('should run `cmd` separated with "." when passing string', function () {
      var target = {method: () => 123};
      assert.strictEqual(utils.invokeMethod(target, "method"), 123);

      var target = {foo: {bar: {baz: () => 123}}};
      assert.strictEqual(utils.invokeMethod(target, "foo.bar.baz"), 123);

      var target = {foo: {bar: {baz: {"": () => 123}}}};
      assert.strictEqual(utils.invokeMethod(target, "foo.bar.baz."), 123);
    });

    it('should handle `cmd` when passing string[]', function () {
      var target = {foo: {"bar.baz": () => 123}};
      assert.strictEqual(utils.invokeMethod(target, ["foo", "bar.baz"]), 123);
    });

    it('should pass the specified arguments', function () {
      var target = {method: (v1, v2, v3) => [v1, v2, v3].join(',')};
      assert.strictEqual(utils.invokeMethod(target, "method", []), ',,');
      assert.strictEqual(utils.invokeMethod(target, "method", [1]), '1,,');
      assert.strictEqual(utils.invokeMethod(target, "method", [1, 2]), '1,2,');
      assert.strictEqual(utils.invokeMethod(target, "method", [1, 2, 3]), '1,2,3');
    });

    it('should treat as no argument when omitted arguments', function () {
      var target = {method: (v1, v2, v3) => [v1, v2, v3].join(',')};
      assert.strictEqual(utils.invokeMethod(target, "method"), ',,');
    });

    it('should throw if target not exist', function () {
      var target;
      assert.throws(() => {
        utils.invokeMethod(target, "method");
      });
    });

    it('should throw if method not exist', function () {
      var target = {};
      assert.throws(() => {
        utils.invokeMethod(target, "method");
      });
    });

    it('should throw if method not function', function () {
      var target = {method: 1};
      assert.throws(() => {
        utils.invokeMethod(target, "method");
      });
    });

    it('should throw if deep method not traceable', function () {
      var target = {foo: 1};
      assert.throws(() => {
        utils.invokeMethod(target, "foo.bar.baz");
      });
    });
  });

  describe('versionCompare()', function () {
    it('should return -1 / 0 / 1 when the first version is < / = / > the second version', function () {
      assert.strictEqual(utils.versionCompare('1', '0'), 1);
      assert.strictEqual(utils.versionCompare('1', '1'), 0);
      assert.strictEqual(utils.versionCompare('1', '2'), -1);
      assert.strictEqual(utils.versionCompare('1', '10'), -1);
      assert.strictEqual(utils.versionCompare('2', '10'), -1);
      assert.strictEqual(utils.versionCompare('10', '1'), 1);
      assert.strictEqual(utils.versionCompare('10', '2'), 1);

      assert.strictEqual(utils.versionCompare('1.1', '1.0'), 1);
      assert.strictEqual(utils.versionCompare('1.1', '1.1'), 0);
      assert.strictEqual(utils.versionCompare('1.1', '1.1.0'), 0);
      assert.strictEqual(utils.versionCompare('1.1', '1.1.0.1'), -1);
      assert.strictEqual(utils.versionCompare('1.1', '1.1.1'), -1);
      assert.strictEqual(utils.versionCompare('1.1', '1.2'), -1);
      assert.strictEqual(utils.versionCompare('1.1.0', '1.1'), 0);
      assert.strictEqual(utils.versionCompare('1.1.0.1', '1.1'), 1);
      assert.strictEqual(utils.versionCompare('1.1.1', '1.1'), 1);
      assert.strictEqual(utils.versionCompare('1.2', '1.1'), 1);

      assert.strictEqual(utils.versionCompare('1.1-alpha', '1.1-alpha'), 0);
      assert.strictEqual(utils.versionCompare('1.1-alpha', '1.1-alpha.0'), 0);
      assert.strictEqual(utils.versionCompare('1.1-alpha', '1.1-alpha.1'), -1);
      assert.strictEqual(utils.versionCompare('1.1-alpha', '1.1-beta'), -1);
      assert.strictEqual(utils.versionCompare('1.1-alpha', '1.1'), -1);
      assert.strictEqual(utils.versionCompare('1.1-alpha.0', '1.1-alpha'), 0);
      assert.strictEqual(utils.versionCompare('1.1-alpha.0', '1.1-alpha.0'), 0);
      assert.strictEqual(utils.versionCompare('1.1-alpha.0', '1.1-alpha.1'), -1);
      assert.strictEqual(utils.versionCompare('1.1-alpha.1', '1.1-alpha'), 1);
      assert.strictEqual(utils.versionCompare('1.1-alpha.1', '1.1-alpha.0'), 1);
      assert.strictEqual(utils.versionCompare('1.1-alpha.1', '1.1-alpha.1'), 0);
      assert.strictEqual(utils.versionCompare('1.1-alpha.1', '1.1-beta'), -1);
      assert.strictEqual(utils.versionCompare('1.1-beta', '1.1-alpha'), 1);
      assert.strictEqual(utils.versionCompare('1.1-beta', '1.1-alpha.1'), 1);
      assert.strictEqual(utils.versionCompare('1.1-beta', '1.1-pre'), -1);
      assert.strictEqual(utils.versionCompare('1.1-pre', '1.1-beta'), 1);
    });
  });

  describe('escapeHtmlComment()', function () {
    it('should escape by inserting \u200B chars between a bad char sequence', function () {
      // starts with ">"
      assert.strictEqual(
        utils.escapeHtmlComment('> a'),
        '\u200B> a',
      );
      assert.strictEqual(
        utils.escapeHtmlComment('\u200B> a'),
        '\u200B\u200B> a',
      );

      // starts with "->"
      assert.strictEqual(
        utils.escapeHtmlComment('-> a'),
        '\u200B-> a',
      );
      assert.strictEqual(
        utils.escapeHtmlComment('\u200B-> a'),
        '\u200B\u200B-> a',
      );

      // contains "-->"
      assert.strictEqual(
        utils.escapeHtmlComment('a --> b'),
        'a -\u200B-> b',
      );
      assert.strictEqual(
        utils.escapeHtmlComment('a -\u200B-> b'),
        'a -\u200B\u200B-> b',
      );

      // contains "--!>"
      assert.strictEqual(
        utils.escapeHtmlComment('a --!> b'),
        'a -\u200B-!> b',
      );
      assert.strictEqual(
        utils.escapeHtmlComment('a -\u200B-!> b'),
        'a -\u200B\u200B-!> b',
      );

      // ends with "<!-"
      assert.strictEqual(
        utils.escapeHtmlComment('a <!-'),
        'a <!\u200B-',
      );
      assert.strictEqual(
        utils.escapeHtmlComment('a <!\u200B-'),
        'a <!\u200B\u200B-',
      );

      // contains "--" (for XML)
      assert.strictEqual(
        utils.escapeHtmlComment('--'),
        '-\u200B-',
      );
      assert.strictEqual(
        utils.escapeHtmlComment('-\u200B-'),
        '-\u200B\u200B-',
      );
    });
  });

  describe('unescapeHtmlComment()', function () {
    function checkUnescape(str) {
      var s = str;
      s = utils.escapeHtmlComment(s);
      s = utils.unescapeHtmlComment(s);
      assert.strictEqual(s, str, `"${escape(s)}" not equal to "${escape(str)}"`);

      var s = str;
      s = utils.escapeHtmlComment(s);
      s = utils.escapeHtmlComment(s);
      s = utils.unescapeHtmlComment(s);
      s = utils.unescapeHtmlComment(s);
      assert.strictEqual(s, str, `"${escape(s)}" not equal to "${escape(str)}"`);
    }

    it('should unescape a comment text escaped with `escapeHtmlComment`', function () {
      // basic
      checkUnescape('<b>basic text</b>');

      // starts with ">"
      checkUnescape('> a');

      // starts with "->"
      checkUnescape('-> a');

      // contains "-->"
      checkUnescape('--> b');
      checkUnescape('a --> b');
      checkUnescape('a -->');

      // contains "--!>"
      checkUnescape('--!> b');
      checkUnescape('a --!> b');
      checkUnescape('a --!>');

      // ends with "<!-"
      checkUnescape('a <!-');

      // contains "--" (for XML)
      checkUnescape('a --');
      checkUnescape('a -- b');
      checkUnescape('-- b');
    });
  });

  describe('escapeFilename()', function () {
    it('should escape " ", "%", "?", "#"', function () {
      assert.strictEqual(
        utils.escapeFilename('path 100% with space? and #frag'),
        'path%20100%25%20with%20space?%20and%20%23frag',
      );
    });

    it('should convert "\\" to "/"', function () {
      assert.strictEqual(
        utils.escapeFilename(r`this\is\my\path`),
        'this/is/my/path',
      );
    });

    it('should keep non-ASCII chars', function () {
      assert.strictEqual(
        utils.escapeFilename('http://example.com/中文/路徑/文件.txt'),
        'http://example.com/中文/路徑/文件.txt',
      );
    });

    it('should keep special chars', function () {
      assert.strictEqual(
        utils.escapeFilename("!\"$&'()*+,-./:;<=>?@[]^_`{|}~"),
        "!\"$&'()*+,-./:;<=>?@[]^_`{|}~",
      );
    });
  });

  describe('quote()', function () {
    it('should encode URI component chars except for "/"', function () {
      assert.strictEqual(
        utils.quote('中文/路徑/文件.txt'),
        '%E4%B8%AD%E6%96%87/%E8%B7%AF%E5%BE%91/%E6%96%87%E4%BB%B6.txt',
      );
    });
  });

  describe('validateFilename()', function () {
    const chars = Array.from({length: 0xA0}).map((_, i) => String.fromCodePoint(i)).join('');

    it('should fix general invalid filename chars', function () {
      // general chars
      assert.strictEqual(
        utils.validateFilename(chars),
        "!_#$%&'()_+,-._0123456789_;_=__@ABCDEFGHIJKLMNOPQRSTUVWXYZ[_]^_`abcdefghijklmnopqrstuvwxyz{_}_",
      );

      // prevent empty
      assert.strictEqual(
        utils.validateFilename(''),
        '_',
      );

      // leading or trailing "~" not allowed by downloads.download() in Chromium
      // (trailing tested above)
      assert.strictEqual(
        utils.validateFilename('~filename'),
        '_filename',
      );
      assert.strictEqual(
        utils.validateFilename('file~name'),
        'file~name',
      );

      // [\xA0\u2000-\u200A\u202F\u205F]: spaces not allowed by downloads.download() in Firefox
      assert.strictEqual(
        utils.validateFilename('file\xA0\u202F\u205Fname'),
        'file___name',
      );
      for (let i = 0x2000, I = 0x200A; i <= I; i++) {
        assert.strictEqual(
          utils.validateFilename(`my${String.fromCodePoint(i)}file`),
          'my_file',
        );
      }

      // keep Unicode chars
      assert.strictEqual(
        utils.validateFilename('中文𠀀'),
        '中文𠀀',
      );
    });

    it("should fix leading/trailing spaces and dots restricted in Windows", function () {
      assert.strictEqual(
        utils.validateFilename(' '),
        '_',
      );
      assert.strictEqual(
        utils.validateFilename('  '),
        '_',
      );
      assert.strictEqual(
        utils.validateFilename('  wsb  '),
        'wsb',
      );

      assert.strictEqual(
        utils.validateFilename('.'),
        '_',
      );
      assert.strictEqual(
        utils.validateFilename('..'),
        '_',
      );

      assert.strictEqual(
        utils.validateFilename('.wsb'),
        '_.wsb',
      );
      assert.strictEqual(
        utils.validateFilename('..wsb'),
        '_..wsb',
      );
      assert.strictEqual(
        utils.validateFilename('  ..wsb'),
        '_..wsb',
      );
      assert.strictEqual(
        utils.validateFilename('foo.'),
        'foo',
      );
      assert.strictEqual(
        utils.validateFilename('foo..  '),
        'foo',
      );
    });

    it('should fix special filenames in Windows', function () {
      assert.strictEqual(
        utils.validateFilename('con'),
        'con_',
      );
      assert.strictEqual(
        utils.validateFilename('prn'),
        'prn_',
      );
      assert.strictEqual(
        utils.validateFilename('aux'),
        'aux_',
      );
      assert.strictEqual(
        utils.validateFilename('com0'),
        'com0_',
      );
      assert.strictEqual(
        utils.validateFilename('com9'),
        'com9_',
      );
      assert.strictEqual(
        utils.validateFilename('lpt0'),
        'lpt0_',
      );
      assert.strictEqual(
        utils.validateFilename('lpt9'),
        'lpt9_',
      );
      assert.strictEqual(
        utils.validateFilename('con.txt'),
        'con_.txt',
      );
      assert.strictEqual(
        utils.validateFilename('prn.txt'),
        'prn_.txt',
      );
      assert.strictEqual(
        utils.validateFilename('aux.txt'),
        'aux_.txt',
      );
      assert.strictEqual(
        utils.validateFilename('com0.txt'),
        'com0_.txt',
      );
      assert.strictEqual(
        utils.validateFilename('com9.txt'),
        'com9_.txt',
      );
      assert.strictEqual(
        utils.validateFilename('lpt0.txt'),
        'lpt0_.txt',
      );
      assert.strictEqual(
        utils.validateFilename('lpt9.txt'),
        'lpt9_.txt',
      );
    });

    it('should escape non-ASCII chars when `forceAscii` is truthy', function () {
      // general chars
      assert.strictEqual(
        utils.validateFilename(chars, true),
        "!_#$%&'()_+,-._0123456789_;_=__@ABCDEFGHIJKLMNOPQRSTUVWXYZ[_]^_`abcdefghijklmnopqrstuvwxyz{_}_",
      );

      // escape Unicode chars
      assert.strictEqual(
        utils.validateFilename('中文𠀀', true),
        '%E4%B8%AD%E6%96%87%F0%A0%80%80',
      );
    });
  });

  describe('dateToId()', function () {
    it('should return an ID from the input Date', function () {
      assert.strictEqual(
        utils.dateToId(new Date(Date.UTC(2020, 0, 2, 3, 4, 5, 67))),
        '20200102030405067',
      );
    });

    it('should return an ID from now if no input Date', function () {
      var idNow = utils.dateToId(new Date());
      var id = utils.dateToId();
      assert.closeTo(Number(id), Number(idNow), 1000);
    });

    it('should round to nearest if date is too large or too small', function () {
      assert.strictEqual(
        utils.dateToId(new Date(Date.UTC(10000, 0, 1, 0, 0, 0, 0))),
        '99991231235959999',
      );
      assert.strictEqual(
        utils.dateToId(new Date(Date.UTC(-1, 0, 1, 0, 0, 0, 0))),
        '00000101000000000',
      );
    });
  });

  describe('idToDate()', function () {
    it('should return a Date from the input ID string', function () {
      assert.deepEqual(
        utils.idToDate('20200102030405067'),
        new Date("2020-01-02T03:04:05.067Z"),
      );
    });

    it('should return null for invalid ID string', function () {
      assert.strictEqual(
        utils.idToDate('2020010203040506'),
        null,
      );
      assert.strictEqual(
        utils.idToDate('wtf'),
        null,
      );
      assert.strictEqual(
        utils.idToDate(''),
        null,
      );
    });

    it('should round to nearest if date is too large or too small', function () {
      assert.deepEqual(
        utils.idToDate('9'.repeat(17)),
        new Date("9999-12-31T23:59:59.999Z"),
      );
      assert.deepEqual(
        utils.idToDate('0'.repeat(17)),
        new Date("0000-01-01T00:00:00.000Z"),
      );
    });
  });

  describe('dateToIdOld()', function () {
    it('should return an ID from the input Date', function () {
      assert.strictEqual(
        utils.dateToIdOld(new Date(2020, 0, 2, 3, 4, 5, 67)),
        '20200102030405',
      );
    });

    it('should return an ID from now if no input Date', function () {
      var idNow = utils.dateToIdOld(new Date());
      var id = utils.dateToIdOld();
      assert.closeTo(Number(id), Number(idNow), 1000);
    });

    it('should round to nearest if date is too large or too small', function () {
      assert.strictEqual(
        utils.dateToIdOld(new Date(10000, 0, 1, 0, 0, 0, 0)),
        '99991231235959',
      );
      assert.strictEqual(
        utils.dateToIdOld(new Date(-1, 0, 1, 0, 0, 0, 0)),
        '00000101000000',
      );
    });
  });

  describe('idToDateOld()', function () {
    it('should return a Date from the input ID string', function () {
      assert.strictEqual(
        utils.idToDateOld('20200102030405').valueOf(),
        new Date(2020, 0, 2, 3, 4, 5).valueOf(),
      );
    });

    it('should return null for invalid ID string', function () {
      assert.strictEqual(
        utils.idToDateOld('202001020304050'),
        null,
      );
      assert.strictEqual(
        utils.idToDateOld('wtf'),
        null,
      );
      assert.strictEqual(
        utils.idToDateOld(''),
        null,
      );
    });

    it('should round to nearest if date is too large or too small', function () {
      assert.strictEqual(
        utils.idToDateOld('9'.repeat(14)).valueOf(),
        new Date(9999, 11, 31, 23, 59, 59, 999).valueOf(),
      );

      var date = new Date(0, 0, 1, 0, 0, 0);
      date.setFullYear(0);
      assert.strictEqual(
        utils.idToDateOld('0'.repeat(14)).valueOf(),
        date.valueOf(),
      );
    });
  });

  describe('crop()', function () {
    it('should crop at `charLimit`', function () {
      var string = 'foo bar 中文𠀀字';

      // incomplete char should not appear
      assert.strictEqual(utils.crop(string, 14), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, 13), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, 12), 'foo bar 中...');
      assert.strictEqual(utils.crop(string, 11), 'foo bar ...');
      assert.strictEqual(utils.crop(string, 10), 'foo bar...');
      assert.strictEqual(utils.crop(string, 9), 'foo ba...');
      assert.strictEqual(utils.crop(string, 3), '...');
      assert.strictEqual(utils.crop(string, 2), '...');
      assert.strictEqual(utils.crop(string, 1), '...');

      // falsy value means no crop
      assert.strictEqual(utils.crop(string, 0), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, null), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string), 'foo bar 中文𠀀字');
    });

    it('should crop at `byteLimit`', function () {
      var string = 'foo bar 中文𠀀字';

      // incomplete char should not appear
      assert.strictEqual(utils.crop(string, 0, 22), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, 0, 21), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, 0, 20), 'foo bar 中文...');
      assert.strictEqual(utils.crop(string, 0, 19), 'foo bar 中文...');
      assert.strictEqual(utils.crop(string, 0, 18), 'foo bar 中文...');
      assert.strictEqual(utils.crop(string, 0, 17), 'foo bar 中文...');
      assert.strictEqual(utils.crop(string, 0, 16), 'foo bar 中...');
      assert.strictEqual(utils.crop(string, 0, 15), 'foo bar 中...');
      assert.strictEqual(utils.crop(string, 0, 14), 'foo bar 中...');
      assert.strictEqual(utils.crop(string, 0, 13), 'foo bar ...');
      assert.strictEqual(utils.crop(string, 0, 12), 'foo bar ...');
      assert.strictEqual(utils.crop(string, 0, 11), 'foo bar ...');
      assert.strictEqual(utils.crop(string, 0, 10), 'foo bar...');
      assert.strictEqual(utils.crop(string, 0, 4), 'f...');
      assert.strictEqual(utils.crop(string, 0, 3), '...');
      assert.strictEqual(utils.crop(string, 0, 2), '...');
      assert.strictEqual(utils.crop(string, 0, 1), '...');

      // falsy value means no crop
      assert.strictEqual(utils.crop(string, 0, 0), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, 0, null), 'foo bar 中文𠀀字');
      assert.strictEqual(utils.crop(string, 0), 'foo bar 中文𠀀字');
    });

    it('should crop at the smaller of `charLimit` and `sizeLimit`', function () {
      var string = 'foo bar 中文𠀀字';

      // crop at the smaller limit
      assert.strictEqual(utils.crop(string, 13, 19), 'foo bar 中文...');
      assert.strictEqual(utils.crop(string, 12, 21), 'foo bar 中...');
    });

    it('should honor custom ellipsis', function () {
      var string = 'foo bar 中文𠀀字';

      assert.strictEqual(utils.crop(string, 12, null, '…'), 'foo bar 中文…');
      assert.strictEqual(utils.crop(string, 11, null, '…'), 'foo bar 中文…');
      assert.strictEqual(utils.crop(string, 10, null, '…'), 'foo bar 中…');
      assert.strictEqual(utils.crop(string, 2, null, '…'), 'f…');
      assert.strictEqual(utils.crop(string, 1, null, '…'), '…');

      assert.strictEqual(utils.crop(string, 12, null, ''), 'foo bar 中文𠀀');
      assert.strictEqual(utils.crop(string, 11, null, ''), 'foo bar 中文');
      assert.strictEqual(utils.crop(string, 10, null, ''), 'foo bar 中文');
      assert.strictEqual(utils.crop(string, 2, null, ''), 'fo');
      assert.strictEqual(utils.crop(string, 1, null, ''), 'f');
    });
  });

  describe('unicodeToUtf8()', function () {
    it('should convert a unicode string into a UTF-8 byte string', function () {
      assert.strictEqual(utils.unicodeToUtf8('\u0000'), '\x00');
      assert.strictEqual(utils.unicodeToUtf8('\u0080'), '\xC2\x80');
      assert.strictEqual(utils.unicodeToUtf8('\u3000'), '\xE3\x80\x80');
      assert.strictEqual(utils.unicodeToUtf8('\uD840\uDC00'), '\xF0\xA0\x80\x80');
      assert.strictEqual(utils.unicodeToUtf8('\u{20000}'), '\xF0\xA0\x80\x80');
      assert.strictEqual(utils.unicodeToUtf8('\u{10FFFF}'), '\xF4\x8F\xBF\xBF');
    });
  });

  describe('utf8ToUnicode()', function () {
    it('should convert a UTF-8 byte string into a unicode string', function () {
      assert.strictEqual(utils.utf8ToUnicode('\x00'), '\u0000');
      assert.strictEqual(utils.utf8ToUnicode('\xC2\x80'), '\u0080');
      assert.strictEqual(utils.utf8ToUnicode('\xE3\x80\x80'), '\u3000');
      assert.strictEqual(utils.utf8ToUnicode('\xF0\xA0\x80\x80'), '\uD840\uDC00');
      assert.strictEqual(utils.utf8ToUnicode('\xF0\xA0\x80\x80'), '\u{20000}');
      assert.strictEqual(utils.utf8ToUnicode('\xF4\x8F\xBF\xBF'), '\u{10FFFF}');
    });
  });

  describe('byteStringToArrayBuffer()', function () {
    it('should convert each char to the corresponding byte', function () {
      // "一天" in Big5
      var buffer = utils.byteStringToArrayBuffer('\xA4\x40\xA4\xD1');
      assert.deepEqual(new Uint8Array(buffer), new Uint8Array([0xA4, 0x40, 0xA4, 0xD1]));

      // "𠀀" in UTF-8 with BOM
      var buffer = utils.byteStringToArrayBuffer('\xEF\xBB\xBF\xF0\xA0\x80\x80');
      assert.deepEqual(new Uint8Array(buffer), new Uint8Array([0xEF, 0xBB, 0xBF, 0xF0, 0xA0, 0x80, 0x80]));

      // "𠀀" in UTF-16BE with BOM
      var buffer = utils.byteStringToArrayBuffer('\xFE\xFF\xD8\x40\xDC\x00');
      assert.deepEqual(new Uint8Array(buffer), new Uint8Array([0xFE, 0xFF, 0xD8, 0x40, 0xDC, 0x00]));

      // "𠀀" in UTF-16LE with BOM
      var buffer = utils.byteStringToArrayBuffer('\xFF\xFE\x40\xD8\x00\xDC');
      assert.deepEqual(new Uint8Array(buffer), new Uint8Array([0xFF, 0xFE, 0x40, 0xD8, 0x00, 0xDC]));

      // blob of green bmp
      var bstr = atob(GREEN_BMP_B64);
      var buffer = utils.byteStringToArrayBuffer(bstr);
      assert.deepEqual(
        new Uint8Array(buffer),
        new Uint8Array([
          66, 77, 60, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 32, 0,
          0, 0, 0, 0, 6, 0, 0, 0, 18, 11, 0, 0, 18, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0,
        ]),
      );
    });
  });

  describe('arrayBufferToByteString()', function () {
    it('should convert each byte in the buffer to the corresponding char', function () {
      // "一天" in Big5
      var buffer = new Uint8Array([0xA4, 0x40, 0xA4, 0xD1]).buffer;
      assert.strictEqual(utils.arrayBufferToByteString(buffer), '\xA4\x40\xA4\xD1');

      // "𠀀" in UTF-8 with BOM
      var buffer = new Uint8Array([0xEF, 0xBB, 0xBF, 0xF0, 0xA0, 0x80, 0x80]).buffer;
      assert.strictEqual(utils.arrayBufferToByteString(buffer), '\xEF\xBB\xBF\xF0\xA0\x80\x80');

      // "𠀀" in UTF-16BE with BOM
      var buffer = new Uint8Array([0xFE, 0xFF, 0xD8, 0x40, 0xDC, 0x00]).buffer;
      assert.strictEqual(utils.arrayBufferToByteString(buffer), '\xFE\xFF\xD8\x40\xDC\x00');

      // "𠀀" in UTF-16LE with BOM
      var buffer = new Uint8Array([0xFF, 0xFE, 0x40, 0xD8, 0x00, 0xDC]).buffer;
      assert.strictEqual(utils.arrayBufferToByteString(buffer), '\xFF\xFE\x40\xD8\x00\xDC');

      // blob of green bmp
      var buffer = new Uint8Array([66, 77, 60, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 6, 0, 0, 0, 18, 11, 0, 0, 18, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0]).buffer;
      assert.strictEqual(btoa(utils.arrayBufferToByteString(buffer)), GREEN_BMP_B64);
    });

    it('should safely call `String.fromCharCode.apply` in chunks for a rather large buffer', function () {
      var spy = sinon.spy(String.fromCharCode, 'apply');

      var buffer = new Uint8Array(1e6).buffer;
      assert.strictEqual(utils.arrayBufferToByteString(buffer), '\x00'.repeat(1e6));

      sinon.assert.calledWithExactly(spy.getCall(0), null, new Uint8Array(65535));
    });

    it('should call `String.fromCharCode.apply` in chunks of size defined by `maxApplyLength`', function () {
      var spy = sinon.spy(String.fromCharCode, 'apply');

      var buffer = new Uint8Array(100).buffer;
      assert.strictEqual(utils.arrayBufferToByteString(buffer, 20), '\x00'.repeat(100));

      sinon.assert.calledWithExactly(spy.getCall(0), null, new Uint8Array(20));
      sinon.assert.calledWithExactly(spy.getCall(1), null, new Uint8Array(20));
      sinon.assert.calledWithExactly(spy.getCall(2), null, new Uint8Array(20));
      sinon.assert.calledWithExactly(spy.getCall(3), null, new Uint8Array(20));
      sinon.assert.calledWithExactly(spy.getCall(4), null, new Uint8Array(20));
      assert.isNull(spy.getCall(5));
    });
  });

  describe('trim()', function () {
    const strings = ['foo', 'bar', 'baz'];

    it('should remove leading and trailing ASCII white spaces', function () {
      for (const space of [' ', '\t', '\n', '\r', '\f']) {
        assert.strictEqual(utils.trim(space + strings.join(space)), strings.join(space));
        assert.strictEqual(utils.trim(strings.join(space) + space), strings.join(space));
        assert.strictEqual(utils.trim(space + strings.join(space) + space), strings.join(space));
        assert.strictEqual(utils.trim(space.repeat(3) + strings.join(space) + space.repeat(3)), strings.join(space));
      }
    });

    it('should preserve non-ASCII white spaces', function () {
      for (const space of ['\u00A0', '\u2009', '\u200A', '\u200B', '\u3000', '\uFEFF']) {
        var s = space + strings.join(space);
        assert.strictEqual(utils.trim(s), s);

        var s = strings.join(space) + space;
        assert.strictEqual(utils.trim(s), s);

        var s = space + strings.join(space) + space;
        assert.strictEqual(utils.trim(s), s);
      }
    });
  });

  describe('split()', function () {
    it('should split the input string at ASCII white spaces', function () {
      var strings = ['foo', 'bar', 'baz'];

      // individual ASCII white space
      for (const space of [' ', '\t', '\n', '\r', '\f']) {
        assert.deepEqual(utils.split(strings.join(space)), strings);
      }

      // mixed ASCII white spaces
      assert.deepEqual(utils.split(strings.join(' \t\r\n\f')), strings);

      // non-ASCII-whitespaces should be ignored
      for (const space of ['\u00A0', '\u2009', '\u200A', '\u200B', '\u3000', '\uFEFF']) {
        assert.deepEqual(utils.split(strings.join(space)), [strings.join(space)]);
      }
    });

    it('should discard empty starting or ending components', function () {
      // starting space
      assert.deepEqual(utils.split(' foo'), ['foo']);

      // ending space
      assert.deepEqual(utils.split('foo '), ['foo']);
    });
  });

  describe('normalizeUrl()', function () {
    it('should encode chars that requires percent encoding with all upper case', function () {
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/中文`),
        `http://example.com/%E4%B8%AD%E6%96%87`,
      );
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/%e4%b8%ad%e6%96%87`),
        `http://example.com/%E4%B8%AD%E6%96%87`,
      );
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/#中文`),
        `http://example.com/#%E4%B8%AD%E6%96%87`,
      );
    });

    it('should encode standalone "%"s', function () {
      // standalone % => %25
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/?123%`),
        `http://example.com/?123%25`,
      );

      // don't touch normal %-encoding
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/?123%20456`),
        `http://example.com/?123%20456`,
      );
    });

    it('should decode over-encoded chars, such as [0-9a-z:!()+,;=], in pathname', function () {
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/%70%61%67%65%3d%28%33%29`),
        `http://example.com/page=(3)`,
      );
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/%3a%21%28%29%2b%2c%3b%3d`),
        `http://example.com/:!()+,;=`,
      );
    });

    it('should decode unreserved chars [0-9A-Za-z-_.~] in search and hash', function () {
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/?%70%61%67%65%2d%33=(5)`),
        `http://example.com/?page-3=(5)`,
      );
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/?p=%2d%5f%2e%7e`),
        `http://example.com/?p=-_.~`,
      );

      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/#%70%61%67%65%2d%33=(5)`),
        `http://example.com/#page-3=(5)`,
      );
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/#p=%2d%5f%2e%7e`),
        `http://example.com/#p=-_.~`,
      );
    });

    it('should reemove empty search/hash', function () {
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/?`),
        `http://example.com/`,
      );
      assert.strictEqual(
        utils.normalizeUrl(`http://example.com/#`),
        `http://example.com/`,
      );
    });
  });

  describe('isUrlAbsolute()', function () {
    it('should return true for absolute URLs', function () {
      assert.strictEqual(utils.isUrlAbsolute(`http://example.com:8000/foo?bar=baz#frag`), true);
      assert.strictEqual(utils.isUrlAbsolute(`https://example.com/`), true);
      assert.strictEqual(utils.isUrlAbsolute(`file:///c/foo/bar`), true);
      assert.strictEqual(utils.isUrlAbsolute(`about:blank`), true);
    });

    it('should return false for relative URLs', function () {
      assert.strictEqual(utils.isUrlAbsolute(`image.png`), false);
      assert.strictEqual(utils.isUrlAbsolute(`中文.png`), false);
      assert.strictEqual(utils.isUrlAbsolute(`/image.png`), false);
      assert.strictEqual(utils.isUrlAbsolute(`//example.com/page`), false);
    });

    it('should not throw for non-string', function () {
      assert.strictEqual(utils.isUrlAbsolute(undefined), false);
      assert.strictEqual(utils.isUrlAbsolute(null), false);
    });
  });

  describe('getRelativeUrl()', function () {
    it('should return a relative URL when given absolute URLs', function () {
      // different since protocol
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `https://example.com/ref`,
        ),
        `http://example.com/page`,
      );

      // different since host
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://sub.example.com/page`,
          `http://example.com/ref`,
        ),
        `//sub.example.com/page`,
      );

      // different since path
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `http://example.com/ref`,
        ),
        `page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page/`,
          `http://example.com/ref`,
        ),
        `page/`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `http://example.com/ref/`,
        ),
        `../page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page/`,
          `http://example.com/ref/`,
        ),
        `../page/`,
      );

      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `http://example.com/sub/ref`,
        ),
        `../page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page/`,
          `http://example.com/sub/ref`,
        ),
        `../page/`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `http://example.com/sub/ref/`,
        ),
        `../../page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page/`,
          `http://example.com/sub/ref/`,
        ),
        `../../page/`,
      );

      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/sub/page`,
          `http://example.com/ref`,
        ),
        `sub/page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/sub/page/`,
          `http://example.com/ref`,
        ),
        `sub/page/`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/sub/page`,
          `http://example.com/ref/`,
        ),
        `../sub/page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/sub/page/`,
          `http://example.com/ref/`,
        ),
        `../sub/page/`,
      );

      // different since search
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page?foo=bar#abc`,
          `http://example.com/page`,
        ),
        `?foo=bar#abc`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `http://example.com/page?foo=bar#abc`,
        ),
        ``,
      );

      // different since hash
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page?foo=bar#abc`,
          `http://example.com/page?foo=bar`,
        ),
        `#abc`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `http://example.com/page#frag`,
        ),
        ``,
      );

      // no difference
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page?foo=bar#abc`,
          `http://example.com/page?foo=bar#abc`,
        ),
        ``,
      );
    });

    it('should return the original URL if input is absolute and base is relative', function () {
      assert.strictEqual(
        utils.getRelativeUrl(
          `http://example.com/page`,
          `image.png`,
        ),
        `http://example.com/page`,
      );
    });

    it('should throw if input is realative and base is absolute', function () {
      assert.throws(() => {
        utils.getRelativeUrl(
          `image.png`,
          `http://example.com/page`,
        );
      });
    });

    it('should return a relative URL when given protocol-relative URLs', function () {
      // different since host
      assert.strictEqual(
        utils.getRelativeUrl(
          `//sub.example.com/page`,
          `//example.com/ref`,
        ),
        `//sub.example.com/page`,
      );

      // different since path
      assert.strictEqual(
        utils.getRelativeUrl(
          `//example.com/page`,
          `//example.com/ref`,
        ),
        `page`,
      );
    });

    it('should return the original URL if input is protocol-relative and base is not', function () {
      assert.strictEqual(
        utils.getRelativeUrl(
          `//sub.example.com/page`,
          `/ref`,
        ),
        `//sub.example.com/page`,
      );
    });

    it('should throw if base is protocol-relative and input is not', function () {
      assert.throws(() => {
        utils.getRelativeUrl(
          `/page`,
          `//example.com/ref`,
        );
      });

      assert.throws(() => {
        utils.getRelativeUrl(
          `page`,
          `//example.com/ref`,
        );
      });
    });

    it('should return a relative URL when given root-relative URLs', function () {
      // different since path
      assert.strictEqual(
        utils.getRelativeUrl(
          `/page`,
          `/ref`,
        ),
        `page`,
      );
    });

    it('should return the original URL if input is root-relative and base is not', function () {
      assert.strictEqual(
        utils.getRelativeUrl(
          `/page`,
          `ref`,
        ),
        `/page`,
      );
    });

    it('should throw if base is root-relative and input is not', function () {
      assert.throws(() => {
        utils.getRelativeUrl(
          `page`,
          `/ref`,
        );
      });
    });

    it('should return a relative URL when given relative URLs (since path)', function () {
      // different since path
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page/`,
          `myroot/ref`,
        ),
        `page/`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page`,
          `myroot/ref/`,
        ),
        `../page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page/`,
          `myroot/ref/`,
        ),
        `../page/`,
      );

      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page`,
          `myroot/sub/ref`,
        ),
        `../page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page/`,
          `myroot/sub/ref`,
        ),
        `../page/`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page`,
          `myroot/sub/ref/`,
        ),
        `../../page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page/`,
          `myroot/sub/ref/`,
        ),
        `../../page/`,
      );

      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/sub/page`,
          `myroot/ref`,
        ),
        `sub/page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/sub/page/`,
          `myroot/ref`,
        ),
        `sub/page/`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/sub/page`,
          `myroot/ref/`,
        ),
        `../sub/page`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/sub/page/`,
          `myroot/ref/`,
        ),
        `../sub/page/`,
      );

      // different since search
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page?foo=bar#abc`,
          `myroot/page`,
        ),
        `?foo=bar#abc`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page`,
          `myroot/page?foo=bar#abc`,
        ),
        ``,
      );

      // different since hash
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page?foo=bar#abc`,
          `myroot/page?foo=bar`,
        ),
        `#abc`,
      );
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page`,
          `myroot/page#frag`,
        ),
        ``,
      );

      // no difference
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page?foo=bar#abc`,
          `myroot/page?foo=bar#abc`,
        ),
        ``,
      );
    });

    it('should return the original URL when given relative URLs in some cases (missing path or so)', function () {
      // path and no path
      assert.strictEqual(
        utils.getRelativeUrl(
          `myroot/page?foo=bar#frag`,
          `?foo1=bar1#frag1`,
        ),
        `myroot/page?foo=bar#frag`,
      );

      // no path and path
      assert.strictEqual(
        utils.getRelativeUrl(
          `?foo=bar#frag`,
          `ref`,
        ),
        `?foo=bar#frag`,
      );

      // search and no search
      assert.strictEqual(
        utils.getRelativeUrl(
          `?foo=bar#frag`,
          `#frag1`,
        ),
        `?foo=bar#frag`,
      );

      // no search and search
      assert.strictEqual(
        utils.getRelativeUrl(
          `#frag`,
          `?foo1=bar1#frag1`,
        ),
        `#frag`,
      );

      // hash and no hash
      assert.strictEqual(
        utils.getRelativeUrl(
          `#frag`,
          ``,
        ),
        `#frag`,
      );

      // no hash and hash
      assert.strictEqual(
        utils.getRelativeUrl(
          ``,
          `#frag1`,
        ),
        ``,
      );
    });
  });

  describe('splitXmlAttribute()', function () {
    it('should return ["", value] for an attribute with no ":"', function () {
      assert.deepEqual(
        utils.splitXmlAttribute('myattr'),
        ['', 'myattr'],
      );
    });

    it('should return [prefix, value] for an attribute with a ":"', function () {
      assert.deepEqual(
        utils.splitXmlAttribute('myns:myattr'),
        ['myns', 'myattr'],
      );
    });

    it('should return [prefixes, value] for an attribute with multiple ":"s', function () {
      assert.deepEqual(
        utils.splitXmlAttribute('myns:myns2:myns3:myattr'),
        ['myns:myns2:myns3', 'myattr'],
      );
    });
  });

  describe('parseHeaderContentType()', function () {
    it('should parse type', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html`),
        {type: "text/html", parameters: {}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`image/svg+xml`),
        {type: "image/svg+xml", parameters: {}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`image/vnd.microsoft.icon`),
        {type: "image/vnd.microsoft.icon", parameters: {}},
      );
    });

    it('should discard invalid chars from the content type', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`noslash`),
        {type: "", parameters: {}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`text/bad?token`),
        {type: "text/bad", parameters: {}},
      );
    });

    it('should parse parameters', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html;charset=utf-8`),
        {type: "text/html", parameters: {charset: "utf-8"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset=utf-8; param1=value1; param2=value2`),
        {type: "text/html", parameters: {charset: "utf-8", param1: "value1", param2: "value2"}},
      );
    });

    it('should ignore spaces around type and parameter', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html  ; charset=utf-8  `),
        {type: "text/html", parameters: {charset: "utf-8"}},
      );
    });

    it('should ignore a parameter with spaces around "=" (not allowed by the spec)', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset =utf-8`),
        {type: "text/html", parameters: {}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset= utf-8`),
        {type: "text/html", parameters: {charset: ""}},
      );
    });

    it('should handle double quotes and escapes', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset="utf-8"`),
        {type: "text/html", parameters: {charset: "utf-8"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(r`text/html; field=" my text\\value with \"quote\" "`),
        {type: "text/html", parameters: {field: r` my text\value with "quote" `}},
      );
    });

    it("should not treat `'` as quote", function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset='utf-8'`),
        {type: "text/html", parameters: {charset: "'utf-8'"}},
      );
    });

    it('should treat type case-insensitively (lower case)', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`TEXT/HTML`),
        {type: "text/html", parameters: {}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`Text/Html`),
        {type: "text/html", parameters: {}},
      );
    });

    it('should treat parameter names case-insensitively (lower case)', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; CHARSET=utf-8; MyKey=myvalue`),
        {type: "text/html", parameters: {charset: "utf-8", mykey: "myvalue"}},
      );
    });

    it('should ignore duplicated parameters', function () {
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset=utf-8; charset=big5`),
        {type: "text/html", parameters: {charset: "utf-8"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentType(`text/html; charset=utf-8; CHARSET=big5`),
        {type: "text/html", parameters: {charset: "utf-8"}},
      );
    });
  });

  describe('parseHeaderContentDisposition()', function () {
    it('should parse type and parameters', function () {
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`attachment; filename=file.html`),
        {type: "attachment", parameters: {filename: "file.html"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename=file.html`),
        {type: "inline", parameters: {filename: "file.html"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`unknown; filename=file.html`),
        {type: "unknown", parameters: {filename: "file.html"}},
      );
    });

    it('should ignore spaces between parameters and between parname and value', function () {
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`attachment;filename=file.html`),
        {type: "attachment", parameters: {filename: "file.html"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline  ; filename  =  file.html `),
        {type: "inline", parameters: {filename: "file.html"}},
      );
    });

    it('should handle quotes and escapes', function () {
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename=" my file.jpg "`),
        {type: "inline", parameters: {filename: " my file.jpg "}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(r`inline; filename="my text\\image \"file\".jpg"`),
        {type: "inline", parameters: {filename: r`my text\image "file".jpg`}},
      );
    });

    it('should handle ext-value as parname*', function () {
      // suppress console output
      sinon.stub(console, 'error');

      // filename*
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename="US-$ rates"; filename*=iso-8859-1'en'%A3%20rates.bmp`),
        {type: "inline", parameters: {filename: "£ rates.bmp"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename*=UTF-8''a%E4%B8%ADb%23c.php`),
        {type: "inline", parameters: {filename: "a中b#c.php"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename*=UTF-8''%22I%20love%20you%22.html`),
        {type: "inline", parameters: {filename: `"I love you".html`}},
      );

      // ignore unsupported encoding
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename*=big5''a%E4%B8%ADb%23c.php`),
        {type: "inline", parameters: {}},
      );

      // ignore invalid UTF-8 sequence
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename*=UTF-8''%EB%EE%EC.txt`),
        {type: "inline", parameters: {}},
      );

      // filename* has higher priority than filename regardless of order
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename=_.bmp; filename*=UTF-8''%E4%B8%AD%E6%96%87%F0%A0%80%80.bmp`),
        {type: "inline", parameters: {filename: "中文𠀀.bmp"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename*=UTF-8''%E4%B8%AD%E6%96%87%F0%A0%80%80.bmp; filename=_.bmp`),
        {type: "inline", parameters: {filename: "中文𠀀.bmp"}},
      );
    });

    it('should treat type case-insensitively (lower case)', function () {
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`ATTACHMENT; filename=file.html`),
        {type: "attachment", parameters: {filename: "file.html"}},
      );

      assert.deepEqual(
        utils.parseHeaderContentDisposition(`AttachMent; filename=file.html`),
        {type: "attachment", parameters: {filename: "file.html"}},
      );
    });

    it('should treat parameter names case-insensitively (lower case)', function () {
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`attachment; FILENAME=file.html`),
        {type: "attachment", parameters: {filename: "file.html"}},
      );

      assert.deepEqual(
        utils.parseHeaderContentDisposition(`attachment; FileName=file.html`),
        {type: "attachment", parameters: {filename: "file.html"}},
      );

      assert.deepEqual(
        utils.parseHeaderContentDisposition(`inline; filename=file.bmp; Size=84`),
        {type: "inline", parameters: {filename: "file.bmp", size: "84"}},
      );
    });

    it('should ignore duplicated parameters', function () {
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`attachment; filename=file.html; filename=file2.html; size=3; size=5`),
        {type: "attachment", parameters: {filename: "file.html", size: "3"}},
      );
      assert.deepEqual(
        utils.parseHeaderContentDisposition(`attachment; filename=file.html; FILENAME=file2.html; size=3; Size=5`),
        {type: "attachment", parameters: {filename: "file.html", size: "3"}},
      );
    });
  });

  describe('parseMetaContentType()', function () {
    context('for double quoted charset', function () {
      it('should return an object with trimmed quoted charset', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset="utf-8"'), {charset: 'utf-8', start: 20, end: 25});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset="utf-8 big5"'), {charset: 'utf-8 big5', start: 20, end: 30});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset="  utf-8  "'), {charset: 'utf-8', start: 20, end: 29});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset="\nutf-8\n"'), {charset: 'utf-8', start: 20, end: 27});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=" \t\r\n\f utf-8 \t\r\n\f "'), {charset: 'utf-8', start: 20, end: 37});
      });

      it('should return the first match', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset="utf-8"; charset="big5"'), {charset: 'utf-8', start: 20, end: 25});
      });

      it('should work with altered case', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; CHARSET="UTF-8"'), {charset: 'UTF-8', start: 20, end: 25});
        assert.deepEqual(utils.parseMetaContentType('text/html; Charset="utf-8"'), {charset: 'utf-8', start: 20, end: 25});
      });

      it('should work with ASCII white spaces around "charset"', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset \t\r\n\f = \t\r\n\f "utf-8"'), {charset: 'utf-8', start: 32, end: 37});
      });

      it('should work with various prefix', function () {
        assert.deepEqual(utils.parseMetaContentType('charset="utf-8"'), {charset: 'utf-8', start: 9, end: 14});
        assert.deepEqual(utils.parseMetaContentType('text/html charset="utf-8"'), {charset: 'utf-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType('application/xhtml+xml;charset="utf-8"'), {charset: 'utf-8', start: 31, end: 36});
        assert.deepEqual(utils.parseMetaContentType('image/svg+xml,charset="utf-8"'), {charset: 'utf-8', start: 23, end: 28});
      });

      it('should return default object for unmatched quote', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset="utf-8'), {charset: undefined, start: undefined, end: undefined});
      });
    });

    context('for single quoted charset', function () {
      it('should return an object with trimmed quoted charset', function () {
        assert.deepEqual(utils.parseMetaContentType("text/html; charset='utf-8'"), {charset: "utf-8", start: 20, end: 25});
        assert.deepEqual(utils.parseMetaContentType("text/html; charset='utf-8 big5'"), {charset: "utf-8 big5", start: 20, end: 30});
        assert.deepEqual(utils.parseMetaContentType("text/html; charset='  utf-8  '"), {charset: "utf-8", start: 20, end: 29});
        assert.deepEqual(utils.parseMetaContentType("text/html; charset='\nutf-8\n'"), {charset: "utf-8", start: 20, end: 27});
        assert.deepEqual(utils.parseMetaContentType("text/html; charset=' \t\r\n\f utf-8 \t\r\n\f '"), {charset: "utf-8", start: 20, end: 37});
      });

      it('should return the first match', function () {
        assert.deepEqual(utils.parseMetaContentType("text/html; charset='utf-8'; charset='big5'"), {charset: 'utf-8', start: 20, end: 25});
      });

      it('should work with altered case', function () {
        assert.deepEqual(utils.parseMetaContentType("text/html; CHARSET='UTF-8'"), {charset: 'UTF-8', start: 20, end: 25});
        assert.deepEqual(utils.parseMetaContentType("text/html; Charset='utf-8'"), {charset: 'utf-8', start: 20, end: 25});
      });

      it('should work with ASCII white spaces around "charset"', function () {
        assert.deepEqual(utils.parseMetaContentType("text/html; charset \t\r\n\f = \t\r\n\f 'utf-8'"), {charset: 'utf-8', start: 32, end: 37});
      });

      it('should work with various prefix', function () {
        assert.deepEqual(utils.parseMetaContentType("charset='utf-8'"), {charset: 'utf-8', start: 9, end: 14});
        assert.deepEqual(utils.parseMetaContentType("text/html charset='utf-8'"), {charset: 'utf-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType("application/xhtml+xml;charset='utf-8'"), {charset: 'utf-8', start: 31, end: 36});
        assert.deepEqual(utils.parseMetaContentType("image/svg+xml,charset='utf-8'"), {charset: 'utf-8', start: 23, end: 28});
      });

      it('should return default object for unmatched quote', function () {
        assert.deepEqual(utils.parseMetaContentType("text/html; charset='utf-8"), {charset: undefined, start: undefined, end: undefined});
      });
    });

    context('for unquoted charset', function () {
      it('should return an object with the charset', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8'), {charset: 'utf-8', start: 19, end: 24});
      });

      it('should truncate at an ASCII white space', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8 foo'), {charset: 'utf-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8\tfoo'), {charset: 'utf-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8\nfoo'), {charset: 'utf-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8\rfoo'), {charset: 'utf-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8\ffoo'), {charset: 'utf-8', start: 19, end: 24});
      });

      it('should truncate at a semicolon', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset=utf-8;foo'), {charset: 'utf-8', start: 19, end: 24});
      });

      it('should return default object for empty value', function () {
        assert.deepEqual(utils.parseMetaContentType("text/html; charset="), {charset: undefined, start: undefined, end: undefined});
      });

      it('should work with altered case', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; CHARSET=UTF-8'), {charset: 'UTF-8', start: 19, end: 24});
        assert.deepEqual(utils.parseMetaContentType('text/html; Charset=utf-8'), {charset: 'utf-8', start: 19, end: 24});
      });

      it('should work with ASCII white spaces around "charset"', function () {
        assert.deepEqual(utils.parseMetaContentType('text/html; charset \t\r\n\f = \t\r\n\f utf-8'), {charset: 'utf-8', start: 31, end: 36});
      });

      it('should work with various prefix', function () {
        assert.deepEqual(utils.parseMetaContentType('charset=utf-8'), {charset: 'utf-8', start: 8, end: 13});
        assert.deepEqual(utils.parseMetaContentType('text/html charset=utf-8'), {charset: 'utf-8', start: 18, end: 23});
        assert.deepEqual(utils.parseMetaContentType("application/xhtml+xml;charset=utf-8"), {charset: 'utf-8', start: 30, end: 35});
        assert.deepEqual(utils.parseMetaContentType("image/svg+xml,charset=utf-8"), {charset: 'utf-8', start: 22, end: 27});
      });
    });

    context('for missing charset', function () {
      it('should return default object', function () {
        assert.deepEqual(utils.parseMetaContentType(''), {charset: undefined, start: undefined, end: undefined});
        assert.deepEqual(utils.parseMetaContentType('text/html'), {charset: undefined, start: undefined, end: undefined});
        assert.deepEqual(utils.parseMetaContentType('text/html charset'), {charset: undefined, start: undefined, end: undefined});
      });
    });
  });

  describe('parseMetaRefresh()', function () {
    it('should return an object with time and url properties', function () {
      assert.deepEqual(utils.parseMetaRefresh(``), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(` `), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(` ;`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(` ,`), {time: undefined, url: undefined});

      assert.deepEqual(utils.parseMetaRefresh(`referred.html`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(`url=referred.html`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(`;url=referred.html`), {time: undefined, url: undefined});

      assert.deepEqual(utils.parseMetaRefresh(`9`), {time: 9, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`0`), {time: 0, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`3.5.1`), {time: 3, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`-1`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(`+1`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(`.123.456`), {time: 0, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`.123.456.`), {time: 0, url: ``});

      assert.deepEqual(utils.parseMetaRefresh(`9 `), {time: 9, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`9;`), {time: 9, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`9,`), {time: 9, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`9 ; `), {time: 9, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`9 , `), {time: 9, url: ``});

      assert.deepEqual(utils.parseMetaRefresh(`1 referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1;referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1,referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 ; referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 , referred.html`), {time: 1, url: `referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`-1 referred.html`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(`+1 referred.html`), {time: undefined, url: undefined});
      assert.deepEqual(utils.parseMetaRefresh(`. referred.html`), {time: 0, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`.123.456 referred.html`), {time: 0, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`.123.456. referred.html`), {time: 0, url: `referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`1:referred.html`), {time: 1, url: ``});
      assert.deepEqual(utils.parseMetaRefresh(`1 u=referred.html`), {time: 1, url: `u=referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 u = referred.html`), {time: 1, url: `u = referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 url referred.html`), {time: 1, url: `url referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`1 url=referred.html`), {time: 1, url: `referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`1 "referred.html"`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 'referred.html'`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 "referred.html 123`), {time: 1, url: `referred.html 123`});
      assert.deepEqual(utils.parseMetaRefresh(`1 "referred.html'123`), {time: 1, url: `referred.html'123`});
      assert.deepEqual(utils.parseMetaRefresh(`1 "referred.html"123`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 'referred.html"123'`), {time: 1, url: `referred.html"123`});
      assert.deepEqual(utils.parseMetaRefresh(`1 'referred.html'123`), {time: 1, url: `referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`1 url="referred.html"`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 url='referred.html'`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 url="referred.html `), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 url="referred.html'123`), {time: 1, url: `referred.html'123`});
      assert.deepEqual(utils.parseMetaRefresh(`1 url='referred.html"123'`), {time: 1, url: `referred.html"123`});
      assert.deepEqual(utils.parseMetaRefresh(`1 url='referred.html'123`), {time: 1, url: `referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`1; URL=referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1, URL=referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 ; URL = referred.html`), {time: 1, url: `referred.html`});
      assert.deepEqual(utils.parseMetaRefresh(`1 , URL = referred.html`), {time: 1, url: `referred.html`});

      assert.deepEqual(utils.parseMetaRefresh(`1; uRl=referred.html`), {time: 1, url: `referred.html`});
    });
  });

  describe('readFileAsArrayBuffer()', function () {
    it('should read the blob and return an array buffer', async function () {
      var blob = new Blob(["ABC123 中文 𠀀"], {type: "text/plain"});
      var ab = await utils.readFileAsArrayBuffer(blob);
      assert.deepEqual([...new Uint8Array(ab)], [65, 66, 67, 49, 50, 51, 32, 228, 184, 173, 230, 150, 135, 32, 240, 160, 128, 128]);
    });
  });

  $describe.skipIf($.noBrowser)('readFileAsDataURL()', function () {
    it('should read the blob and return a data URL', async function () {
      var greenBmp = atob(GREEN_BMP_B64);
      var ab = utils.byteStringToArrayBuffer(greenBmp);
      var blob = new Blob([ab], {type: "image/bmp"});
      var datauri = await utils.readFileAsDataURL(blob);
      assert.strictEqual(datauri, `data:image/bmp;base64,${GREEN_BMP_B64}`);
    });
  });

  $describe.skipIf($.noBrowser)('readFileAsText()', function () {
    it('should return a string in the specified charset', async function () {
      var blob = new Blob(["ABC123 中文 𠀀"], {type: "text/plain"});
      var str = await await utils.readFileAsText(blob, 'UTF-8');
      assert.strictEqual(str, "ABC123 中文 𠀀");
    });

    it('should return a string in UTF-8 if charset not specified', async function () {
      var blob = new Blob(["ABC123 中文 𠀀"], {type: "text/plain"});
      var str = await await utils.readFileAsText(blob);
      assert.strictEqual(str, "ABC123 中文 𠀀");
    });

    it('should return a byte string if charset is falsy', async function () {
      var blob = new Blob(["ABC123 中文 𠀀"], {type: "text/plain"});
      var str = await await utils.readFileAsText(blob, false);
      assert.strictEqual(utils.utf8ToUnicode(str), "ABC123 中文 𠀀");
    });
  });

  $describe.skipIf($.noBrowser)('readFileAsDocument()', function () {
    it('should read the blob and return a document', async function () {
      var html = `<a href="http://example.com">ABC123 中文 𠀀</a>`;
      var blob = new Blob([html], {type: "text/html; charset=utf-8"});
      var doc = await utils.readFileAsDocument(blob);
      assert.strictEqual(doc.querySelector('a').textContent, 'ABC123 中文 𠀀');
      assert.strictEqual(doc.querySelector('a').getAttribute('href'), 'http://example.com');
    });
  });

  $describe.skipIf($.noBrowser)('parseCssFile()', function () {
    it('should take BOM as 1st priority', async function () {
      // UTF-8
      var str = '@charset "Big5"; content: "abc中文𠀀"';
      var u8ar = await encodeText('\uFEFF' + str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'ISO-8859-1', 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'UTF-8',
      });

      // UTF-16BE
      var str = '@charset "Big5"; content: "abc中文𠀀"';
      var u8ar = await encodeText('\uFEFF' + str, 'utf-16be');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'ISO-8859-1', 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'UTF-16BE',
      });

      // UTF-16LE
      var str = '@charset "Big5"; content: "abc中文𠀀"';
      var u8ar = await encodeText('\uFEFF' + str, 'utf-16le');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'ISO-8859-1', 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'UTF-16LE',
      });

      // output BOM only for @charset
      var str = 'content: "abc中文𠀀"';
      var u8ar = await encodeText('\uFEFF' + str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'ISO-8859-1', 'GBK'), {
        text: str,
        charset: 'UTF-8',
      });
    });

    it('should take header charset as 2nd priority', async function () {
      // utf-8
      var str = '@charset "Big5"; content: "abc中文𠀀"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'utf-8', 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'utf-8',
      });

      // utf-16be
      var str = '@charset "Big5"; content: "abc中文𠀀"';
      var u8ar = await encodeText(str, 'utf-16be');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'utf-16be', 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'utf-16be',
      });

      // big5
      var str = '@charset "UTF-8"; content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'big5', 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'big5',
      });

      // ISO-8859-1
      var str = '@charset "UTF-8"; content: "abcÆ©®±¼"';
      var u8ar = await encodeText(str, 'iso-8859-1');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'ISO-8859-1'), {
        text: '\uFEFF' + str,
        charset: 'ISO-8859-1',
      });

      // output BOM only for @charset
      var str = 'content: "abc中文𠀀"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, 'UTF-8', 'GBK'), {
        text: str,
        charset: 'UTF-8',
      });
    });

    it('should take @charset as 3rd priority', async function () {
      // UTF-8
      var str = '@charset "UTF-8"; content: "abc中文𠀀"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'Big5'), {
        text: '\uFEFF' + str,
        charset: 'UTF-8',
      });

      // Big5
      var str = '@charset "Big5"; content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'GBK'), {
        text: '\uFEFF' + str,
        charset: 'Big5',
      });

      // fix bad UTF-16 declaration to UTF-8
      var str = '@charset "utf-16BE"; content: "abc中文"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob), {
        text: '\uFEFF' + str,
        charset: 'utf-8',
      });

      var str = '@charset "UTF-16le"; content: "abc中文"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob), {
        text: '\uFEFF' + str,
        charset: 'utf-8',
      });

      // ignore bad @charset
      var str = '@CHARSET "UTF-8"; content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'big5'), {
        text: str,
        charset: 'big5',
      });

      var str = "@charset 'UTF-8'; content: 'abc中文'";
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'Big5'), {
        text: str,
        charset: 'Big5',
      });

      var str = '@charset  "UTF-8"; content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'Big5'), {
        text: str,
        charset: 'Big5',
      });
    });

    it('should take environment charset as 4th priority', async function () {
      // UTF-8
      var str = 'content: "abc中文𠀀"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'UTF-8'), {
        text: str,
        charset: 'UTF-8',
      });

      // Big5
      var str = 'content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'Big5'), {
        text: str,
        charset: 'Big5',
      });

      // Big5
      var str = 'content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob, null, 'Big5'), {
        text: str,
        charset: 'Big5',
      });
    });

    it('should treat as byte string as 5th priority', async function () {
      // UTF-8
      var str = 'content: "abc中文𠀀"';
      var u8ar = await encodeText(str, 'utf-8');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob), {
        text: utils.arrayBufferToByteString(u8ar),
        charset: null,
      });

      // Big5
      var str = 'content: "abc中文"';
      var u8ar = await encodeText(str, 'big5');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob), {
        text: utils.arrayBufferToByteString(u8ar),
        charset: null,
      });

      // ISO-8859-1
      var str = 'content: "abcÆ©®±¼"';
      var u8ar = await encodeText(str, 'ISO-8859-1');
      var blob = new Blob([u8ar], {type: 'text/css'});
      assert.deepEqual(await utils.parseCssFile(blob), {
        text: utils.arrayBufferToByteString(u8ar),
        charset: null,
      });
    });
  });

  $describe.skipIf($.noBrowser)('rewriteCssFile()', function () {
    it('should force UTF-8 if charset is known', async function () {
      const rewriter = async css => `${css} /* rewritten */`;

      var data = new Blob([`div::after { content: "中文"; }`], {type: 'text/css'});
      var result = await utils.rewriteCssFile(data, 'utf-8', rewriter);
      assert.strictEqual(result.type.toLowerCase(), 'text/css;charset=utf-8');
      assert.strictEqual(await utils.readFileAsText(result, 'UTF-8'), 'div::after { content: "中文"; } /* rewritten */');
    });

    it('should contain no charset if charset is unknown', async function () {
      const rewriter = async css => `${css} /* rewritten */`;

      var data = new Blob([`div::after { content: "中文"; }`], {type: 'text/css'});
      var result = await utils.rewriteCssFile(data, undefined, rewriter);
      assert.strictEqual(result.type.toLowerCase(), 'text/css');
      assert.strictEqual(await utils.readFileAsText(result, 'UTF-8'), 'div::after { content: "中文"; } /* rewritten */');
    });
  });

  describe('rewriteCssText()', function () {
    context('for general rules', function () {
      const options = {
        rewriteImportUrl: url => ({url}),
        rewriteFontFaceUrl: url => ({url}),
        rewriteBackgroundUrl: url => ({url: `http://example.com/${url}`}),
      };

      async function testByteStringRewriting(input, expected, charset) {
        // read as byte string when charset hint is missing
        var u8ar = await encodeText(input, charset);
        var blob = new Blob([u8ar], {type: 'text/css'});
        var {text: parsedText, charset: parsedCharset} = await utils.parseCssFile(blob);

        // rewrite the parsed CSS text
        var bstr = utils.rewriteCssText(parsedText, options);
        var ab = utils.byteStringToArrayBuffer(bstr);
        var blob = new Blob([ab], {type: 'text/css'});

        // re-read as the original charset
        var {text: output, charset} = await utils.parseCssFile(blob, charset);

        assert.isNull(parsedCharset);
        assert.strictEqual(output, expected);
      }

      it('should rewrite `url()`s in general CSS rules', function () {
        var input = `body { image-background: url(image.jpg); }`;
        var expected = `body { image-background: url("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url('image.jpg'); }`;
        var expected = `body { image-background: url("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url("image.jpg"); }`;
        var expected = `body { image-background: url("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should rewrite `url()`s in general CSS rules under a `@keyframes`', function () {
        var input = `\
@keyframes mykeyframe {
  from { background-image: url(image.bmp); }
  to { background-image: url("image.bmp"); }
}`;
        var expected = `\
@keyframes mykeyframe {
  from { background-image: url("http://example.com/image.bmp"); }
  to { background-image: url("http://example.com/image.bmp"); }
}`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should keep original spaces', function () {
        var input = `body{image-background:url(image.jpg);}`;
        var expected = `body{image-background:url("http://example.com/image.jpg");}`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url(  image.jpg  ) ; }`;
        var expected = `body { image-background: url(  "http://example.com/image.jpg"  ) ; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body\t{\timage-background\t:\turl(\timage.jpg\t)\t;\t}`;
        var expected = `body\t{\timage-background\t:\turl(\t"http://example.com/image.jpg"\t)\t;\t}`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url(  "image.jpg"  ) ; }`;
        var expected = `body { image-background: url(  "http://example.com/image.jpg"  ) ; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url(\t"image.jpg"\t) ; }`;
        var expected = `body { image-background: url(\t"http://example.com/image.jpg"\t) ; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should keep original case', function () {
        var input = `body { image-background: URL(image.jpg); }`;
        var expected = `body { image-background: URL("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: uRl(image.jpg); }`;
        var expected = `body { image-background: uRl("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: URL("image.jpg"); }`;
        var expected = `body { image-background: URL("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: uRl("image.jpg"); }`;
        var expected = `body { image-background: uRl("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should treat space-only URL as ""', function () {
        var input = `body { image-background: url(); }`;
        var expected = `body { image-background: url("http://example.com/"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url( ); }`;
        var expected = `body { image-background: url( "http://example.com/"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url(  ); }`;
        var expected = `body { image-background: url(  "http://example.com/"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `body { image-background: url(   ); }`;
        var expected = `body { image-background: url(   "http://example.com/"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should escape quotes in the URL', function () {
        var input = `body { image-background: url('i "like" it.jpg'); }`;
        var expected = r`body { image-background: url("http://example.com/i \"like\" it.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should not rewrite URLs in a comment', function () {
        var input = `/*url(image.jpg)*/`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `/*url(image.jpg)*/body { color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body/*url(image.jpg)*/{ color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body {/*url(image.jpg)*/color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color/*url(image.jpg)*/: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color:/*url(image.jpg)*/red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red/*url(image.jpg)*/; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red;/*url(image.jpg)*/}`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red; }/*url(image.jpg)*/`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should handle misc patterns correctly', function () {
        var input = `body { image-background: url(''); }`;
        var expected = `body { image-background: url("http://example.com/"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`body { image-background: url(\)); }`;
        var expected = r`body { image-background: url("http://example.com/)"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`body { image-background: var(--my-var,url()); }`;
        var expected = r`body { image-background: var(--my-var,url("http://example.com/")); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('image ignore unrelated patterns', function () {
        var input = `div::after { content: "url(image.jpg)" }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `[myattr="url(image.jpg)"] { }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('image ignore unrelated patterns without breaking similar normal rewriting', function () {
        var input = r`.my\"class\" { background-image: url("image.jpg"); }`;
        var expected = r`.my\"class\" { background-image: url("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should ignore unrelated rules', function () {
        var input = `@import "file.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `@import url("file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `@namespace url("file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `@font-face { font-family: myfont; src: url("file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should escape or replace certain chars', function () {
        // 0x01~0x1F and 0x7F (except for newlines) should be escaped
        var input = `.mycls { background-image: url("\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0B\x0E\x0F"); }`;
        var expected = r`.mycls { background-image: url("http://example.com/\1 \2 \3 \4 \5 \6 \7 \8 \9 \b \e \f "); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `.mycls { background-image: url("\x10\x11\x12\x13\x14\x15\x16\x17\x18\x19\x1A\x1B\x1C\x1D\x1E\x1F\x7F"); }`;
        var expected = r`.mycls { background-image: url("http://example.com/\10 \11 \12 \13 \14 \15 \16 \17 \18 \19 \1a \1b \1c \1d \1e \1f \7f "); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        // escaped sequence of 0x01~0x1F and 0x7F should keep escaped
        var input = r`.mycls { background-image: url("\1 \2 \3 \4 \5 \6 \7 \8 \9 \a \b \c \d \e \f "); }`;
        var expected = r`.mycls { background-image: url("http://example.com/\1 \2 \3 \4 \5 \6 \7 \8 \9 \a \b \c \d \e \f "); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`.mycls { background-image: url("\10 \11 \12 \13 \14 \15 \16 \17 \18 \19 \1a \1b \1c \1d \1e \1f \7f "); }`;
        var expected = r`.mycls { background-image: url("http://example.com/\10 \11 \12 \13 \14 \15 \16 \17 \18 \19 \1a \1b \1c \1d \1e \1f \7f "); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        // null, surrogate, and char code > 0x10FFFF should be replaced with \uFFFD
        var input = r`.mycls { background-image: url("\0 \D800 \DFFF \110000"); }`;
        var expected = `.mycls { background-image: url("http://example.com/\uFFFD\uFFFD\uFFFD\uFFFD"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        // other chars should be unescaped
        var input = r`.mycls { background-image: url("\80 \4E00 \20000 \10FFFF "); }`;
        var expected = `.mycls { background-image: url("http://example.com/\u{80}\u{4E00}\u{20000}\u{10FFFF}"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      $it.xfail()('should not rewrite a `url()` with bad extra components after a quoted string', function () {
        // bad URL, should be skipped
        var input = r`.mycls { background-image: url("image.jpg"foo); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg" foo); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg""foo"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg" "foo"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg"'foo'); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg" 'foo'); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg" url(foo)); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("image.jpg" url("foo")); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should not rewrite a `url()` with newline in a quoted string', function () {
        // bad string, should be skipped
        var input = r`.mycls { background-image: url("image.jpg
); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url('image.jpg
); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should strip escaped newlines in a quoted string', function () {
        // escaped newlines should be stripped
        var input = r`.mycls { background-image: url("my\
image\
.jpg"); }`;
        var expected = r`.mycls { background-image: url("http://example.com/myimage.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`.mycls { background-image: url('my\
image\
.jpg'); }`;
        var expected = r`.mycls { background-image: url("http://example.com/myimage.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      $it.xfail()('should not rewrite a `url()` with EOF in a quoted string', function () {
        // bad string, should be skipped to the end
        var input = r`.mycls { background-image: url("img.jpg`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url("url(img.jpg)`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url('img.jpg`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url('url(img.jpg)`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      $it.xfail()('should not rewrite a `url()` with escaped EOF in a quoted string', function () {
        // bad string, should be skipped to the end
        var input = `.mycls { background-image: url("img.jpg\\`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `.mycls { background-image: url("url(img.jpg)\\`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `.mycls { background-image: url('img.jpg\\`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `.mycls { background-image: url('url(img.jpg)\\`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should not rewrite a `url()` with bad chars in an unquoted url', function () {
        // bad URL, should be skipped
        var input = r`.mycls { background-image: url(image"foo.jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url(image"foo".jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url(image'foo.jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url(image'foo'.jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url(image(foo.jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url(url(foo).jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should strip last newline in an unquoted url', function () {
        // last whitespaces, should be stripped
        var input = r`.mycls { background-image: url(image.jpg
); }`;
        var expected = r`.mycls { background-image: url("http://example.com/image.jpg"
); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should not rewrite a `url()` with intermediate newline in an unquoted url', function () {
        // bad url, should be skipped
        var input = r`.mycls { background-image: url(image.jpg
foo); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should not rewrite a `url()` with escaped newline in an unquoted url', function () {
        // bad escape, should be skipped
        var input = r`.mycls { background-image: url(image\
.jpg); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = r`.mycls { background-image: url(image.jpg\
); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should not rewrite a `url()` with EOF in an unquoted url', function () {
        // bad url, should be skipped to the end
        var input = `.mycls { background-image: url(img.jpg`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should not rewrite a `url()` with escaped EOF in an unquoted url', function () {
        // bad escape, should be skipped to the end
        var input = `.mycls { background-image: url(img.jpg\\`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      $it.skipIf($.noBrowser)('should safely rewrite when the CSS is treated as byte string', async function () {
        // A CSS file missing a charset hint should be handled as a byte string
        // and be recoverable when read as the original charset.

        await testByteStringRewriting(
          'body { background-image: url("abc中文𠀀"); }',
          'body { background-image: url("http://example.com/abc中文𠀀"); }',
          'UTF-8',
        );

        await testByteStringRewriting(
          'body { background-image: url("archæology±¼.html"); }',
          'body { background-image: url("http://example.com/archæology±¼.html"); }',
          'ISO-8859-1',
        );

        await testByteStringRewriting(
          'body { background-image: url("abc中文"); }',
          'body { background-image: url("http://example.com/abc中文"); }',
          'big5',
        );
      });

      $it.xfail()('should safely rewrite when the CSS is treated as byte string (UTF-16)', async function () {
        // UTF-16 is not ASCII compatible, and thus reading as byte string is
        // not expected to work. Provide BOM instead.

        await testByteStringRewriting(
          'body { background-image: url("abc中文𠀀"); }',
          'body { background-image: url("http://example.com/abc中文𠀀"); }',
          'UTF-16',
        );
      });

      $it.xfail()('should safely rewrite when the CSS is treated as byte string (Big5)', async function () {
        await testByteStringRewriting(
          '/* 許功蓋 */ p::after { content: "淚豹"; } /* 璞珮 */',
          '/* 許功蓋 */ p::after { content: "淚豹"; } /* 璞珮 */',
          'big5',
        );

        await testByteStringRewriting(
          'body { background-image: url("許功蓋"); }',
          'body { background-image: url("http://example.com/許功蓋"); }',
          'big5',
        );

        await testByteStringRewriting(
          'body { background-image: url("功蓋天"); }',
          'body { background-image: url("http://example.com/功蓋天"); }',
          'big5',
        );
      });

      it('should handle `recordUrl`', function () {
        var options = {
          rewriteImportUrl: url => ({url}),
          rewriteFontFaceUrl: url => ({url}),
          rewriteBackgroundUrl: url => ({url: `http://example.com/${url}`, recordUrl: url}),
        };

        var input = `body { image-background: url(image.jpg); }`;
        var expected = `body { image-background: /*scrapbook-orig-url="image.jpg"*/url("http://example.com/image.jpg"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should work for an async rewriter', async function () {
        var options = {
          rewriteImportUrl: async url => ({url}),
          rewriteFontFaceUrl: async url => ({url}),
          rewriteBackgroundUrl: async url => ({url: `http://example.com/${url}`}),
        };

        var input = `body { image-background: url(image.jpg); }`;
        var expected = `body { image-background: url("http://example.com/image.jpg"); }`;
        assert.strictEqual(await utils.rewriteCssText(input, options), expected);
      });
    });

    context('for @font-face rules', function () {
      const options = {
        rewriteImportUrl: url => ({url}),
        rewriteFontFaceUrl: url => ({url: `http://example.com/${url}`}),
        rewriteBackgroundUrl: url => ({url}),
      };

      it('should rewrite `url()`s in a @font-face rule', function () {
        var input = `@font-face { font-family: myfont; src: url(file.woff); }`;
        var expected = `@font-face { font-family: myfont; src: url("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@font-face { font-family: myfont; src: url('file.woff'); }`;
        var expected = `@font-face { font-family: myfont; src: url("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@font-face { font-family: myfont; src: url("file.woff"); }`;
        var expected = `@font-face { font-family: myfont; src: url("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should keep original spaces', function () {
        var input = `@font-face{font-family:myfont;src:url(file.woff);}`;
        var expected = `@font-face{font-family:myfont;src:url("http://example.com/file.woff");}`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@font-face { font-family: myfont; src  : url(  file.woff  )  ; }`;
        var expected = `@font-face { font-family: myfont; src  : url(  "http://example.com/file.woff"  )  ; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `\t@font-face\t{\tfont-family\t:\tmyfont\t;\tsrc\t:\turl(\tfile.woff\t)\t;\t}`;
        var expected = `\t@font-face\t{\tfont-family\t:\tmyfont\t;\tsrc\t:\turl(\t"http://example.com/file.woff"\t)\t;\t}`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should keep original case', function () {
        var input = `@font-face { font-family: myfont; src: URL(file.woff); }`;
        var expected = `@font-face { font-family: myfont; src: URL("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@font-face { font-family: myfont; src: UrL(file.woff); }`;
        var expected = `@font-face { font-family: myfont; src: UrL("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should escape quotes', function () {
        var input = `@font-face { font-family: myfont; src: url('i"like"it.woff'); }`;
        var expected = r`@font-face { font-family: myfont; src: url("http://example.com/i\"like\"it.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should skip comments', function () {
        var input = `/*@font-face{src:url(file.woff)}*/`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `/*@font-face{src:url(file.woff)}*/body { color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body/*@font-face{src:url(file.woff)}*/{ color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body {/*@font-face{src:url(file.woff)}*/color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color/*@font-face{src:url(file.woff)}*/: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color:/*@font-face{src:url(file.woff)}*/red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red/*@font-face{src:url(file.woff)}*/; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red;/*@font-face{src:url(file.woff)}*/}`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should ignore unrelated patterns', function () {
        var input = `div::after { content: "@font-face{src:url(file.woff)}" }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `[myattr="@font-face{src:url(file.woff)}"] { }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should ignore unrelated patterns without breaking similar normal rewriting', function () {
        var input = r`.my\"class\" { }
@font-face { src: url("file.woff"); }`;
        var expected = r`.my\"class\" { }
@font-face { src: url("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should strip escaped newlines in a quoted string', function () {
        // escaped newlines should be stripped
        var input = r`@font-face { font-family: myfont; src: url("my\
font\
.woff"); }`;
        var expected = `@font-face { font-family: myfont; src: url("http://example.com/myfont.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`@font-face { font-family: myfont; src: url('my\
font\
.woff'); }`;
        var expected = `@font-face { font-family: myfont; src: url("http://example.com/myfont.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should handle `recordUrl`', function () {
        var options = {
          rewriteImportUrl: url => ({url}),
          rewriteFontFaceUrl: url => ({url: `http://example.com/${url}`, recordUrl: url}),
          rewriteBackgroundUrl: url => ({url}),
        };

        var input = `@font-face { font-family: myfont; src: url(file.woff); }`;
        var expected = `@font-face { font-family: myfont; src: /*scrapbook-orig-url="file.woff"*/url("http://example.com/file.woff"); }`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should work for an async rewriter', async function () {
        var options = {
          rewriteImportUrl: async url => ({url}),
          rewriteFontFaceUrl: async url => ({url: `http://example.com/${url}`}),
          rewriteBackgroundUrl: async url => ({url}),
        };

        var input = `@font-face { font-family: myfont; src: url(file.woff); }`;
        var expected = `@font-face { font-family: myfont; src: url("http://example.com/file.woff"); }`;
        assert.strictEqual(await utils.rewriteCssText(input, options), expected);
      });
    });

    context('for @import rules', function () {
      const options = {
        rewriteImportUrl: url => ({url: `http://example.com/${url}`}),
        rewriteFontFaceUrl: url => ({url}),
        rewriteBackgroundUrl: url => ({url}),
      };

      it('should rewrite URLs in an @import rule', function () {
        var input = `@import "file.css";`;
        var expected = `@import "http://example.com/file.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import 'file.css';`;
        var expected = `@import "http://example.com/file.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import url(file.css);`;
        var expected = `@import url("http://example.com/file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import url('file.css');`;
        var expected = `@import url("http://example.com/file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import url("file.css");`;
        var expected = `@import url("http://example.com/file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should keep original spaces', function () {
        var input = `@import   "file.css"  ;`;
        var expected = `@import   "http://example.com/file.css"  ;`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import\t"file.css"\t;`;
        var expected = `@import\t"http://example.com/file.css"\t;`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import   url(  file.css   )  ;`;
        var expected = `@import   url(  "http://example.com/file.css"   )  ;`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import\turl(\tfile.css\t)\t;`;
        var expected = `@import\turl(\t"http://example.com/file.css"\t)\t;`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should keep original case', function () {
        var input = `@import URL(file.css);`;
        var expected = `@import URL("http://example.com/file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import URl(file.css);`;
        var expected = `@import URl("http://example.com/file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should escape quotes', function () {
        var input = `@import 'I"love"you.css';`;
        var expected = r`@import "http://example.com/I\"love\"you.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import url('I"love"you.css');`;
        var expected = r`@import url("http://example.com/I\"love\"you.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should not rewrite URLs in a comment', function () {
        var input = `/*@import url(file.css);*/`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `/*@import url(file.css);*/body { color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body/*@import url(file.css);*/{ color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body {/*@import url(file.css);*/color: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color/*@import url(file.css);*/: red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color:/*@import url(file.css);*/red; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red/*@import url(file.css);*/; }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `body { color: red;/*@import url(file.css);*/}`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should ignore unrelated patterns', function () {
        var input = `div::after { content: "@import url(file.css);" }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);

        var input = `[myattr="@import url(file.css);"] { }`;
        assert.strictEqual(utils.rewriteCssText(input, options), input);
      });

      it('should ignore unrelated patterns without breaking similar normal rewriting', function () {
        var input = r`.my\"class\" { }
@import "file.css";`;
        var expected = r`.my\"class\" { }
@import "http://example.com/file.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should strip escaped newlines in a quoted string', function () {
        // escaped newlines should be stripped
        var input = r`@import "my\
file\
.css";`;
        var expected = `@import "http://example.com/myfile.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`@import 'my\
file\
.css';`;
        var expected = `@import "http://example.com/myfile.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`@import url("my\
file\
.css");`;
        var expected = `@import url("http://example.com/myfile.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = r`@import url('my\
file\
.css');`;
        var expected = `@import url("http://example.com/myfile.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should handle `recordUrl`', function () {
        var options = {
          rewriteImportUrl: url => ({url: `http://example.com/${url}`, recordUrl: url}),
          rewriteFontFaceUrl: url => ({url}),
          rewriteBackgroundUrl: url => ({url}),
        };

        var input = `@import "file.css";`;
        var expected = `@import /*scrapbook-orig-url="file.css"*/"http://example.com/file.css";`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);

        var input = `@import url(file.css);`;
        var expected = `@import /*scrapbook-orig-url="file.css"*/url("http://example.com/file.css");`;
        assert.strictEqual(utils.rewriteCssText(input, options), expected);
      });

      it('should work for an async rewriter', async function () {
        var options = {
          rewriteImportUrl: async url => ({url: `http://example.com/${url}`}),
          rewriteFontFaceUrl: async url => ({url}),
          rewriteBackgroundUrl: async url => ({url}),
        };

        var input = `@import "file.css";`;
        var expected = `@import "http://example.com/file.css";`;
        assert.strictEqual(await utils.rewriteCssText(input, options), expected);
      });
    });

    context('resource map handling', function () {
      it('should use replacement CSS variables for general URLs when resource map is used', function () {
        var map = {};
        var options = {
          rewriteImportUrl: url => ({url: `http://import.example.com/${url}`}),
          rewriteFontFaceUrl: url => ({url: `http://font.example.com/${url}`}),
          rewriteBackgroundUrl: url => ({url: `http://image.example.com/${url}`}),
          resourceMap: map,
        };

        var input = `@import "file.css";
@font-face { font-family: myfont; src: url(file.woff); }
body { image-background: url(image.jpg); }
div { image-background: url(image2.jpg); }`;
        var regex = cssRegex`@import "http://import.example.com/file.css";
@font-face { font-family: myfont; src: url("http://font.example.com/file.woff"); }
body { image-background: var(${/(--sb(\d+)-1)/}); }
div { image-background: var(${/(--sb(\d+)-2)/}); }`;
        var result = utils.rewriteCssText(input, options);
        var match = result.match(regex);
        assert.isArray(match);
        assert.strictEqual(match[2], match[4]);
        assert.deepEqual(map, {
          "http://image.example.com/image.jpg": match[1],
          "http://image.example.com/image2.jpg": match[3],
        });
      });
    });
  });

  describe('rewriteSrcset()', function () {
    it('should return synchronously for a synchronous rewriter', function () {
      const rewriter = url => `<${url}>`;

      var testCases = [
        [
          ['http://example.com', '2x'],
          ['https://example.com', '3x'],
          ['image.jpg', '4x'],
          ['//example.com', '5x'],
          ['/image.bmp', '6x'],
          ['about:blank', '7x'],
          ['data:text/plain,foo', '8x'],
        ],
        [
          ['http://example.com', '60w'],
          ['https://example.com', '80w'],
          ['image.jpg', '100w'],
          ['//example.com', '200w'],
          ['/image.bmp', '300w'],
          ['about:blank', '400w'],
          ['data:text/plain,foo', '500w'],
        ],
        [
          ['http://example.com'],
          ['https://example.com', '2x'],
          ['image.jpg', '100w'],
        ],
      ];

      for (const testCase of testCases) {
        // individual ASCII white space
        for (const space of [' ', '\t', '\n', '\r', '\f', ' \t ']) {
          // space required for a URL without descriptor to prevent ambiguity
          if (testCase === testCases[2]) {
            var input = testCase.map(p => p.join(space)).join(',' + space);
            var expected = testCase.map(p => [`<${p[0]}>`].concat(p.slice(1)).join(space)).join(',' + space);
            assert.strictEqual(utils.rewriteSrcset(input, rewriter), expected);
            continue;
          }

          // least spaces
          var input = testCase.map(p => p.join(space)).join(',');
          var expected = testCase.map(p => [`<${p[0]}>`].concat(p.slice(1)).join(space)).join(',');
          assert.strictEqual(utils.rewriteSrcset(input, rewriter), expected);

          // more spaces
          var input = testCase.map(p => space + p.join(space) + space).join(',');
          var expected = testCase.map(p => space + [`<${p[0]}>`].concat(p.slice(1)).join(space) + space).join(',');
          assert.strictEqual(utils.rewriteSrcset(input, rewriter), expected);
        }

        // non-ASCII-whitespaces should be ignored (treated as part of the URL)
        for (const space of ['\u00A0', '\u2009', '\u200A', '\u200B', '\u3000', '\uFEFF']) {
          // least spaces
          var input = testCase.map(p => p.join(space)).join(',');
          var expected = `<${input}>`;
          assert.strictEqual(utils.rewriteSrcset(input, rewriter), expected);

          // more spaces
          var input = testCase.map(p => space + p.join(space) + space).join(',');
          var expected = `<${input}>`;
          assert.strictEqual(utils.rewriteSrcset(input, rewriter), expected);
        }
      }
    });

    it('should return asynchronously for an asynchronous rewriter', async function () {
      const rewriter = async url => `<${url}>`;

      var testCases = [
        [
          ['http://example.com', '2x'],
          ['https://example.com', '3x'],
          ['image.jpg', '4x'],
          ['//example.com', '5x'],
          ['/image.bmp', '6x'],
          ['about:blank', '7x'],
          ['data:text/plain,foo', '8x'],
        ],
        [
          ['http://example.com', '60w'],
          ['https://example.com', '80w'],
          ['image.jpg', '100w'],
          ['//example.com', '200w'],
          ['/image.bmp', '300w'],
          ['about:blank', '400w'],
          ['data:text/plain,foo', '500w'],
        ],
        [
          ['http://example.com'],
          ['https://example.com', '2x'],
          ['image.jpg', '100w'],
        ],
      ];

      for (const testCase of testCases) {
        // individual ASCII white space
        for (const space of [' ', '\t', '\n', '\r', '\f', ' \t ']) {
          // space required for a URL without descriptor to prevent ambiguity
          if (testCase === testCases[2]) {
            var input = testCase.map(p => p.join(space)).join(',' + space);
            var expected = testCase.map(p => [`<${p[0]}>`].concat(p.slice(1)).join(space)).join(',' + space);
            assert.strictEqual(await utils.rewriteSrcset(input, rewriter), expected);
            continue;
          }

          // least spaces
          var input = testCase.map(p => p.join(space)).join(',');
          var expected = testCase.map(p => [`<${p[0]}>`].concat(p.slice(1)).join(space)).join(',');
          assert.strictEqual(await utils.rewriteSrcset(input, rewriter), expected);

          // more spaces
          var input = testCase.map(p => space + p.join(space) + space).join(',');
          var expected = testCase.map(p => space + [`<${p[0]}>`].concat(p.slice(1)).join(space) + space).join(',');
          assert.strictEqual(await utils.rewriteSrcset(input, rewriter), expected);
        }

        // non-ASCII-whitespaces should be ignored (treated as part of the URL)
        for (const space of ['\u00A0', '\u2009', '\u200A', '\u200B', '\u3000', '\uFEFF']) {
          // least spaces
          var input = testCase.map(p => p.join(space)).join(',');
          var expected = `<${input}>`;
          assert.strictEqual(await utils.rewriteSrcset(input, rewriter), expected);

          // more spaces
          var input = testCase.map(p => space + p.join(space) + space).join(',');
          var expected = `<${input}>`;
          assert.strictEqual(await utils.rewriteSrcset(input, rewriter), expected);
        }
      }
    });
  });

  describe('rewriteUrls()', function () {
    it('should return synchronously for a synchronous rewriter', function () {
      const rewriter = url => `<${url}>`;

      var urls = [
        'http://example.com',
        'https://example.com',
        '//example.com',
        '/image.bmp',
        'image.jpg',
        'about:blank',
        'data:text/css,',
      ];

      // individual ASCII white space
      for (const space of [' ', '\t', '\n', '\r', '\f', ' \t ']) {
        const input = urls.join(space);
        const expected = urls.map(url => `<${url}>`).join(' ');
        assert.strictEqual(utils.rewriteUrls(input, rewriter), expected);
      }

      // non-ASCII-whitespaces should be ignored (treated as part of the URL)
      for (const space of ['\u00A0', '\u2009', '\u200A', '\u200B', '\u3000', '\uFEFF']) {
        const input = urls.join(space);
        const expected = `<${input}>`;
        assert.strictEqual(utils.rewriteUrls(input, rewriter), expected);
      }
    });

    it('should return asynchronously for an asynchronous rewriter', async function () {
      const rewriter = async url => `<${url}>`;

      var urls = [
        'http://example.com',
        'https://example.com',
        '//example.com',
        '/image.bmp',
        'image.jpg',
        'about:blank',
        'data:text/css,',
      ];

      // individual ASCII white space
      for (const space of [' ', '\t', '\n', '\r', '\f', ' \t ']) {
        const input = urls.join(space);
        const expected = urls.map(url => `<${url}>`).join(' ');
        assert.strictEqual(await utils.rewriteUrls(input, rewriter), expected);
      }

      // non-ASCII-whitespaces should be ignored (treated as part of the URL)
      for (const space of ['\u00A0', '\u2009', '\u200A', '\u200B', '\u3000', '\uFEFF']) {
        const input = urls.join(space);
        const expected = `<${input}>`;
        assert.strictEqual(await utils.rewriteUrls(input, rewriter), expected);
      }
    });
  });

  describe('rewriteCommaSeparatedUrls()', function () {
    it('should return synchronously for a synchronous rewriter', function () {
      const rewriter = url => `<${url}>`;
      assert.strictEqual(
        utils.rewriteCommaSeparatedUrls('http://example.com,https://example.com', rewriter),
        '<http://example.com>,<https://example.com>',
      );
      assert.strictEqual(
        utils.rewriteCommaSeparatedUrls(' http://example.com , https://example.com ', rewriter),
        '<http://example.com>,<https://example.com>',
      );
    });

    it('should return asynchronously for an asynchronous rewriter', async function () {
      const rewriter = async url => `<${url}>`;
      assert.strictEqual(
        await utils.rewriteCommaSeparatedUrls('http://example.com,https://example.com', rewriter),
        '<http://example.com>,<https://example.com>',
      );
      assert.strictEqual(
        await utils.rewriteCommaSeparatedUrls(' http://example.com , https://example.com ', rewriter),
        '<http://example.com>,<https://example.com>',
      );
    });
  });

  $describe.skipIf($.noBrowser)('getMetaRefreshTarget()', function () {
    it('should return the URL resolved with `baseUrl`', function () {
      var doc = createDocFixture({name: 'meta', attrs: {
        "http-equiv": "refresh",
        "content": "0; page.html?id=123",
      }});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page.html?id=123');
    });

    it('should return undefined when there is no meta refresh', function () {
      var doc = createDocFixture();
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);
    });

    it('should return the last meta refresh URL when there are many', function () {
      var doc = createDocFixture({name: 'head', children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page1.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page2.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page3.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page3.html');
    });

    it('should skip invalid URLs', function () {
      var doc = createDocFixture({name: 'head', children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page1.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page2.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; https://exa[mple.org"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page2.html');
    });

    it('should skip a meta refresh if not in HTML namespace', function () {
      var doc = createDocFixture({
        type: 'svg',
        name: 'meta', ns: NS_SVG,
        attrs: {"http-equiv": "refresh", "content": "0; page1.html"},
      });
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);
    });

    it('should return the URL resolved with altered base URL if there is a base[href]', function () {
      var doc = createDocFixture({name: 'head', children: [
        {name: 'base', attrs: {target: "_blank"}},
        {name: 'base', attrs: {href: "./baseUrl/"}},
        {name: 'base', attrs: {href: "./baseUrl2/"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/baseUrl/page.html');
    });

    it('should ignore base[href] with invalid URL', function () {
      var doc = createDocFixture({name: 'head', children: [
        {name: 'base', attrs: {target: "_blank"}},
        {name: 'base', attrs: {href: "https://exa[mple.org/"}},
        {name: 'base', attrs: {href: "./baseUrl2/"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page.html');
    });

    it('should ignore base[href] if not in HTML namespace', function () {
      var doc = createDocFixture({name: 'body', children: [
        {name: 'svg', ns: NS_SVG, children: [
          {name: 'base', ns: NS_SVG, attrs: {href: "./baseUrl/"}},
        ]},
        {name: 'math', ns: NS_MATHML, children: [
          {name: 'base', ns: NS_MATHML, attrs: {href: "./baseUrl2/"}},
        ]},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page.html');
    });

    it('should skip a meta refresh if time is non-0', function () {
      var doc = createDocFixture({name: 'meta', attrs: {"http-equiv": "refresh", "content": "1; page1.html"}});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);
    });

    it('should return the last meta refresh URL with least time when `includeDelayedRefresh` is truthy', function () {
      var doc = createDocFixture({name: 'head', children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "1; page1.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "1; page2.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "2; page3.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "2; page4.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/', {includeDelayedRefresh: true}), 'https://example.org/page2.html');
    });

    it('should skip invalid URLs when `includeDelayedRefresh` is truthy', function () {
      var doc = createDocFixture({name: 'head', children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; https://exa[mple.org/"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "1; page1.html"}},
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "1; page2.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/', {includeDelayedRefresh: true}), 'https://example.org/page2.html');
    });

    it('should skip a meta refresh if in <noscript>', function () {
      var doc = createDocFixture({name: 'noscript', children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);

      // ignore svg:noscript
      var doc = createDocFixture({name: 'noscript', ns: NS_SVG, children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page.html');

      // don't ignore noscript svg:noscript
      var doc = createDocFixture({name: 'noscript', children: [
        {name: 'noscript', ns: NS_SVG, children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ]},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);
    });

    it('should not skip a meta refresh in <noscript> when `includeNoscript` is truthy', function () {
      var doc = createDocFixture({name: 'noscript', children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/', {includeNoscript: true}), 'https://example.org/page.html');
    });

    it('should skip a meta refresh if in <noframes>', function () {
      var doc = createDocFixture({
        tagName: 'noframes',
        children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ],
      });
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);

      // ignore svg:noframes
      var doc = createDocFixture({name: 'noframes', ns: NS_SVG, children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page.html');

      // don't ignore noframes svg:noframes
      var doc = createDocFixture({name: 'noframes', children: [
        {name: 'noframes', ns: NS_SVG, children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ]},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);
    });

    it('should not skip a meta refresh in <noframes> when `includeNoframes` is truthy', function () {
      var doc = createDocFixture({
        tagName: 'noframes',
        children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ],
      });
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/', {includeNoframes: true}), 'https://example.org/page.html');
    });

    it('should skip a meta refresh if in <noembed>', function () {
      var doc = createDocFixture({
        tagName: 'noembed',
        children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ],
      });
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);

      // ignore svg:noembed
      var doc = createDocFixture({name: 'noembed', ns: NS_SVG, children: [
        {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), 'https://example.org/page.html');

      // don't ignore noembed svg:noembed
      var doc = createDocFixture({name: 'noembed', children: [
        {name: 'noembed', ns: NS_SVG, children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ]},
      ]});
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/'), undefined);
    });

    it('should not skip a meta refresh in <noembed> when `includeNoembed` is truthy', function () {
      var doc = createDocFixture({
        tagName: 'noembed',
        children: [
          {name: 'meta', attrs: {"http-equiv": "refresh", "content": "0; page.html"}},
        ],
      });
      assert.strictEqual(utils.getMetaRefreshTarget(doc, 'https://example.org/', {includeNoembed: true}), 'https://example.org/page.html');
    });
  });

  $describe.skipIf($.noBrowser)('getOffsetInSource()', function () {
    it('should correctly handle `node` and `offset`', function () {
      const sample = document.createElement('template');
      sample.innerHTML = `
<section>
<p id="topic">My Title</p>
<p>My <strong>weight</strong> text.</p>
<!-- my <comment> -->
</section>
`;
      const section = sample.content.querySelector('section');

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[0], 0), 9);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[0], 1), 10);

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[1], 0), 24);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[1], 1), 32);

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[2], 0), 36);

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3], 0), 40);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3].childNodes[0], 0), 40);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3].childNodes[0], 3), 43);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3], 1), 43);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3].childNodes[1], 0), 51);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3].childNodes[1], 1), 57);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3], 2), 66);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3].childNodes[2], 0), 66);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3].childNodes[2], 6), 72);
      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[3], 3), 72);

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[4], 0), 76);

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[5], 0), 81);

      assert.strictEqual(utils.getOffsetInSource(section, section.childNodes[6], 0), 98);
    });

    it('should correctly handle special chars in a text node', function () {
      // treated as `1 &lt; 2; 3 &gt; 2; a &amp; b`
      var sample = document.createElement('template');
      sample.innerHTML = `
<section>
1 &lt; 2; 3 &gt; 2; a &amp; b
<p>My Title</p>
</section>
`;
      var section = sample.content.querySelector('section');
      var idx = utils.getOffsetInSource(section, section.childNodes[1], 0);
      assert.strictEqual(section.outerHTML.slice(idx, idx + 8), 'My Title');

      // treated as `1 &lt; 2; 3 &gt; 2; a &amp; b`
      var sample = document.createElement('template');
      sample.innerHTML = `
<section>
1 < 2; 3 > 2; a & b
<p>My Title</p>
</section>
`;
      var section = sample.content.querySelector('section');
      var idx = utils.getOffsetInSource(section, section.childNodes[1], 0);
      assert.strictEqual(section.outerHTML.slice(idx, idx + 8), 'My Title');
    });

    it('should correctly handle special chars in an attribute', function () {
      // treated as `title="mytitle"`
      var sample = document.createElement('template');
      sample.innerHTML = `
<section>
<p title=mytitle>My Title</p>
</section>
`;
      var section = sample.content.querySelector('section');
      var idx = utils.getOffsetInSource(section, section.childNodes[1], 0);
      assert.strictEqual(section.outerHTML.slice(idx, idx + 8), 'My Title');

      // treated as `title="<s>title &amp; name</s>"`
      var sample = document.createElement('template');
      sample.innerHTML = `
<section>
<p title="<s>title & name</s>">My Title</p>
</section>
`;
      var section = sample.content.querySelector('section');
      var idx = utils.getOffsetInSource(section, section.childNodes[1], 0);
      assert.strictEqual(section.outerHTML.slice(idx, idx + 8), 'My Title');

      // treated as `title="&quot;123&quot;"`
      var sample = document.createElement('template');
      sample.innerHTML = `
<section>
<p title="&quot;123&quot;">My Title</p>
</section>
`;
      var section = sample.content.querySelector('section');
      var idx = utils.getOffsetInSource(section, section.childNodes[1], 0);
      assert.strictEqual(section.outerHTML.slice(idx, idx + 8), 'My Title');

      // treated as `title="&quot;123&quot;"`
      var sample = document.createElement('template');
      sample.innerHTML = `
<section>
<p title='"123"'>My Title</p>
</section>
`;
      var section = sample.content.querySelector('section');
      var idx = utils.getOffsetInSource(section, section.childNodes[1], 0);
      assert.strictEqual(section.outerHTML.slice(idx, idx + 8), 'My Title');
    });

    it('should throw if `parent` does not contain `node`', function () {
      const sample = document.createElement('template');
      sample.innerHTML = `
<section>
<p id="topic">My Title</p>
<p>My <strong>weight</strong> text.</p>
<!-- my <comment> -->
</section>
`;
      const section = sample.content.querySelector('section');

      assert.throws(() => {
        utils.getOffsetInSource(section.querySelector('p'), section.querySelector('p strong'), 0);
      });
    });
  });

  $describe.skipIf($.noBrowser)('getSelection()', function () {
    it('should get the document selection', function () {
      const sel = document.getSelection();
      const saved = utils.getSelectionRanges(sel);
      sel.removeAllRanges();
      const elem = document.createElement('div');
      elem.textContent = 'foo';
      document.body.appendChild(elem);
      try {
        const range = document.createRange();
        range.selectNodeContents(elem);
        sel.addRange(range);
        assert.strictEqual(utils.getSelection(), sel);
        assert.strictEqual(utils.getSelection().rangeCount, 1);
        assert.strictEqual(utils.getSelection().getRangeAt(0).toString(), 'foo');
      } finally {
        elem.remove();
        sel.removeAllRanges();
        for (const r of saved) { sel.addRange(r); }
      }
    });

    it('should accept an explicit root node', function () {
      assert.strictEqual(utils.getSelection(document), utils.getSelection());
    });
  });

  $describe.skipIf($.noBrowser)('getSelectedNodes()', function () {
    let doc, p, a, b, c, range;

    beforeEach(function () {
      ({doc, range} = createSelectionDoc('<p id="p">{<span id="a">AAA</span><span id="b">B}BB</span><span id="c">CCC</span></p>', {mimeType: 'text/html'}));
      p = doc.querySelector('#p');
      a = doc.querySelector('#a');
      b = doc.querySelector('#b');
      c = doc.querySelector('#c');
    });

    it('should return fully contained element nodes by default', function () {
      const nodes = utils.getSelectedNodes({query: [range], whatToShow: NodeFilter.SHOW_ELEMENT});
      assert.deepEqual(nodes.map((node) => node.id), ['a']);
    });

    it('should include partially selected nodes and ancestors when `fuzzy` is truthy', function () {
      const nodes = utils.getSelectedNodes({query: [range], whatToShow: NodeFilter.SHOW_ELEMENT, fuzzy: true});
      assert.ok(nodes.includes(p));
      assert.ok(nodes.includes(a));
      assert.ok(nodes.includes(b));
      assert.ok(!nodes.includes(c));
    });

    it('should apply `nodeFilter`', function () {
      const nodes = utils.getSelectedNodes({query: [range], whatToShow: NodeFilter.SHOW_ELEMENT, nodeFilter: (node) => node.id !== 'a'});
      assert.deepEqual(nodes.map((node) => node.id), []);
    });

    it('should return an empty array for a collapsed range', function () {
      const collapsed = doc.createRange();
      collapsed.setStart(a.firstChild, 0);
      collapsed.setEnd(a.firstChild, 0);
      assert.strictEqual(utils.getSelectedNodes({query: [collapsed]}).length, 0);
    });
  });

  $describe.skipIf($.noBrowser)('getSelectionRanges()', function () {
    it('should return the array as-is when an array is passed', function () {
      const ranges = [];
      assert.strictEqual(utils.getSelectionRanges(ranges), ranges);
    });

    it('should collect ranges from a selection', function () {
      const {doc, range} = createSelectionDoc('<p>{foo}</p>', {mimeType: 'text/html'});
      const sel = {rangeCount: 1, getRangeAt: () => range};
      const ranges = utils.getSelectionRanges(sel);
      assert.strictEqual(ranges.length, 1);
      assert.strictEqual(ranges[0], range);
    });

    it('should return an empty array when the document has no selection', function () {
      const doc = createDocFixture({code: '<p>foo</p>'});
      assert.deepEqual(utils.getSelectionRanges(doc), []);
    });
  });

  $describe.skipIf($.noBrowser)('getSafeRanges()', function () {
    function formatRanges(doc, range) {
      return utils.getSafeRanges(range)
        .map((part) => {
          const div = doc.createElement('div');
          div.appendChild(part.cloneContents());
          return div.innerHTML;
        })
        .filter(Boolean);
    }

    it('should split nodes from startContainer to commonAncestorContainer', function () {
      const CASES = [
        {
          input: '<ns>{tss<ns2>ts2</ns2>tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['tss<ns2>ts2</ns2>tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>ts{s<ns2>ts2</ns2>tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['s', '<ns2>ts2</ns2>tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss{<ns2>ts2</ns2>tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['<ns2>ts2</ns2>tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss<ns2>{ts2</ns2>tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['ts2', 'tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss<ns2>ts{2</ns2>tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['2', 'tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss<ns2>ts2{</ns2>tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss<ns2>ts2</ns2>{tse</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['tse', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss<ns2>ts2</ns2>ts{e</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['e', '<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>tss<ns2>ts2</ns2>tse{</ns><nm>tm</nm><ne>t}e</ne>',
          expected: ['<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm>}',
          expected: ['s', '<nm>tm</nm>'],
        },
      ];

      for (let i = 0; i < CASES.length; i++) {
        const {input, expected} = CASES[i];
        const {doc, range} = createSelectionDoc(input);
        assert.notStrictEqual(range.startContainer, range.commonAncestorContainer, input);
        assert.deepEqual(formatRanges(doc, range), expected, input);
      }
    });

    it('should split nodes from endContainer to commonAncestorContainer', function () {
      const CASES = [
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes<ne2>te2</ne2>tee}</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes<ne2>te2</ne2>tee'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes<ne2>te2</ne2>te}e</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes<ne2>te2</ne2>', 'te'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes<ne2>te2</ne2>}tee</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes<ne2>te2</ne2>'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes<ne2>te2}</ne2>tee</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes', 'te2'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes<ne2>te}2</ne2>tee</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes', 'te'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes<ne2>}te2</ne2>tee</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>tes}<ne2>te2</ne2>tee</ne>',
          expected: ['s', '<nm>tm</nm>', 'tes'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>te}s<ne2>te2</ne2>tee</ne>',
          expected: ['s', '<nm>tm</nm>', 'te'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm><ne>}tes<ne2>te2</ne2>tee</ne>',
          expected: ['s', '<nm>tm</nm>'],
        },
        {
          input: '{<nm>tm</nm><ne>t}e</ne>',
          expected: ['<nm>tm</nm>', 't'],
        },
      ];

      for (let i = 0; i < CASES.length; i++) {
        const {input, expected} = CASES[i];
        const {doc, range} = createSelectionDoc(input);
        assert.notStrictEqual(range.endContainer, range.commonAncestorContainer, input);
        assert.deepEqual(formatRanges(doc, range), expected, input);
      }
    });

    it('should include the middle part in one range', function () {
      const CASES = [
        {
          input: '{<nm>tm</nm>}',
          expected: ['<nm>tm</nm>'],
        },
        {
          input: '{<nm>tms<nm2>tm2</nm2>tme</nm>}',
          expected: ['<nm>tms<nm2>tm2</nm2>tme</nm>'],
        },
        {
          input: '<ns>t{s</ns><nm>tms<nm2>tm2</nm2>tme</nm><ne>t}e</ne>',
          expected: ['s', '<nm>tms<nm2>tm2</nm2>tme</nm>', 't'],
        },
        {
          input: '<ns><n1>t1</n1>{<n2>t2</n2></ns><nm>tm</nm><ne><n1>t1</n1>}<n2>t2</n2></ne>',
          expected: ['<n2>t2</n2>', '<nm>tm</nm>', '<n1>t1</n1>'],
        },
      ];

      for (let i = 0; i < CASES.length; i++) {
        const {input, expected} = CASES[i];
        const {doc, range} = createSelectionDoc(input);
        assert.deepEqual(formatRanges(doc, range), expected, input);
      }
    });

    it('should split text-like nodes', function () {
      const CASES = [
        {
          input: 'f{oob}ar',
          expected: ['oob'],
        },
        {
          input: '<!--com{men}t-->',
          expected: ['<!--men-->'],
        },
        {
          input: '<![CDATA[com{men}t]]>',
          expected: ['<![CDATA[men]]>'],
        },
        {
          input: 'xy{}z',
          expected: [],
        },
      ];

      for (let i = 0; i < CASES.length; i++) {
        const {input, expected} = CASES[i];
        const {doc, range} = createSelectionDoc(input);
        assert.deepEqual(formatRanges(doc, range), expected, input);
      }
    });

    it('should merge starting or ending text-like node with the middle part', function () {
      const CASES = [
        {
          input: 't{s<nm>tm</nm><ne>t}e</ne>',
          expected: ['s<nm>tm</nm>', 't'],
        },
        {
          input: '<ns>t{s</ns><nm>tm</nm>t}e',
          expected: ['s', '<nm>tm</nm>t'],
        },
        {
          input: 't{s<nm>tm</nm>t}e',
          expected: ['s<nm>tm</nm>t'],
        },
        {
          input: '<!--t{s--><nm>tm</nm><!--t}e-->',
          expected: ['<!--s--><nm>tm</nm><!--t-->'],
        },
        {
          input: '<![CDATA[t{s]]><nm>tm</nm><![CDATA[t}e]]>',
          expected: ['<![CDATA[s]]><nm>tm</nm><![CDATA[t]]>'],
        },
      ];

      for (let i = 0; i < CASES.length; i++) {
        const {input, expected} = CASES[i];
        const {doc, range} = createSelectionDoc(input);
        assert.deepEqual(formatRanges(doc, range), expected, input);
      }
    });
  });

  $describe.skipIf($.noBrowser)('getSafeSelectionRanges()', function () {
    it('should return an empty array when there is no range', function () {
      assert.deepEqual(utils.getSafeSelectionRanges([]), []);
    });

    it('should split and flatten the parts of each range', function () {
      const {doc, range} = createSelectionDoc('<div id="o"><span id="m1">{1</span>mid<span id="m2">2}</span></div>', {mimeType: 'text/html'});
      const texts = utils.getSafeSelectionRanges([range]).filter((r) => r.toString() !== '').map((r) => r.toString());
      assert.deepEqual(texts, ['1', 'mid', '2']);
    });

    it('should get the ranges of a root node via getSelection and split them in order', function () {
      const {doc, range} = createSelectionDoc('<div id="o"><span id="m1">{1</span>mid<span id="m2">2}</span></div>', {mimeType: 'text/html'});
      const range2 = doc.createRange();
      range2.selectNodeContents(doc.querySelector('#m1'));
      const ranges = [range, range2];
      const sel = {rangeCount: ranges.length, getRangeAt: (i) => ranges[i]};
      const stub = sinon.stub(doc, 'getSelection').returns(sel);
      const texts = utils.getSafeSelectionRanges(doc)
        .filter((r) => r.toString() !== '').map((r) => r.toString());
      assert.strictEqual(stub.callCount, 1);
      assert.strictEqual(stub.firstCall.thisValue, doc);
      assert.deepEqual(texts, ['1', 'mid', '2', '1']);
    });
  });
});
