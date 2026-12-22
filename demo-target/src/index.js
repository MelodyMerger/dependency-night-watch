const _ = require('lodash');
const minimist = require('minimist');
const semver = require('semver');
const dayjs = require('dayjs');
const ms = require('ms');
const { v4: uuidv4 } = require('uuid');
const chalk = require('chalk');
const yargsParser = require('yargs-parser');
const { nanoid } = require('nanoid');
const { Command } = require('commander');

function runDemo() {
  return {
    chunked: _.chunk([1, 2, 3, 4], 2),
    args: minimist(['--foo=bar']),
    validSemver: semver.valid('7.3.2'),
    formattedDate: dayjs('2020-01-01').format('YYYY-MM-DD'),
    duration: ms('1d'),
    id: uuidv4(),
    colored: chalk.blue('hello'),
    parsedYargs: yargsParser('--port=8080'),
    nano: nanoid(5),
    version: new Command().version('6.0.0').version()
  };
}

module.exports = { runDemo };
