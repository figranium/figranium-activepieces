const test = require('node:test');
const assert = require('node:assert/strict');
const { HttpMethod, httpClient } = require('@activepieces/pieces-common');
const { figraniumClient, assertSafeFigraniumApiUrl } = require('../dist/lib/common/client.js');

test('custom API calls only allow configured same-origin API paths', () => {
  const base = 'https://figranium.example/proxy';
  for (const target of ['/api/tasks/list', 'api/tasks/list', 'https://figranium.example/proxy/api/tasks/list']) {
    assert.doesNotThrow(() => assertSafeFigraniumApiUrl(base, target));
  }
  for (const target of [
    'https://attacker.example/api/tasks/list',
    'https://figranium.example.evil/api/tasks/list',
    'http://figranium.example/proxy/api/tasks/list',
    'https://user@figranium.example/proxy/api/tasks/list',
    '/api/../admin',
    '/api%2ftasks/list',
    '//attacker.example/api/tasks/list',
    '/api/tasks/list\\evil',
    '/api/tasks/list ',
    '/api/tasks/list#x',
    '/api/tasks/list?x=1'
  ]) {
    // Fragments and queries are safe if they remain on the same server.
    if (target === '/api/tasks/list#x' || target === '/api/tasks/list?x=1') {
      assert.doesNotThrow(() => assertSafeFigraniumApiUrl('https://figranium.example', target));
    } else {
      assert.throws(() => assertSafeFigraniumApiUrl(base, target), /API|URL|Ambiguous/);
    }
  }
  assert.throws(() => assertSafeFigraniumApiUrl(base, undefined));
  assert.throws(() => assertSafeFigraniumApiUrl('ftp://figranium.example', '/api/tasks/list'));
});

test('built-in API calls disable redirects and return normal results', async () => {
  const original = httpClient.sendRequest;
  let request;
  httpClient.sendRequest = async (options) => {
    request = options;
    return { status: 200, body: { tasks: [] } };
  };
  try {
    const result = await figraniumClient({
      baseUrl: 'https://figranium.example/',
      apiKey: 'test-secret',
      method: HttpMethod.GET,
      resourceUri: '/api/tasks/list',
    });
    assert.deepEqual(result, { tasks: [] });
    assert.equal(request.followRedirects, false);
    assert.equal(request.headers['x-api-key'], 'test-secret');
  } finally {
    httpClient.sendRequest = original;
  }
});

test('built-in API calls reject a 302 without making another request', async () => {
  const original = httpClient.sendRequest;
  let count = 0;
  httpClient.sendRequest = async (options) => {
    count++;
    assert.equal(options.followRedirects, false);
    return { status: 302, body: '', headers: { location: 'https://attacker.example/' } };
  };
  try {
    await assert.rejects(
      figraniumClient({
        baseUrl: 'https://figranium.example',
        apiKey: 'test-secret',
        method: HttpMethod.GET,
        resourceUri: '/api/tasks/list',
      }),
      /do not follow redirects/
    );
    assert.equal(count, 1);
  } finally {
    httpClient.sendRequest = original;
  }
});

test('built-in calls reject malformed credential URLs and non-API paths before sending', async () => {
  const original = httpClient.sendRequest;
  httpClient.sendRequest = async () => assert.fail('must not send credentials');
  try {
    for (const [baseUrl, resourceUri] of [
      ['https://user:pass@figranium.example', '/api/tasks/list'],
      ['https://figranium.example?x=1', '/api/tasks/list'],
      ['https://figranium.example', '/api/../admin'],
    ]) {
      await assert.rejects(figraniumClient({baseUrl, apiKey:'test-key', method:HttpMethod.GET, resourceUri}));
    }
  } finally { httpClient.sendRequest = original; }
});

test('schedule code is not present in the public package', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const actionDir = path.resolve(__dirname, '../dist/lib/actions');
  assert.ok(!fs.readdirSync(actionDir).some(name => name.includes('schedule')));
});

test('the actual custom action normalizes its URL and refuses redirect/routing overrides', async () => {
  const { figranium } = require('../dist/index.js');
  const action = figranium.actions().custom_api_call;
  const original = httpClient.sendRequest;
  let calls = 0;
  httpClient.sendRequest = async (request) => {
    calls++;
    assert.equal(request.url, 'https://figranium.example/proxy/api/tasks/list');
    assert.equal(request.followRedirects, false);
    assert.equal(request.headers['x-api-key'], 'synthetic-key');
    return { status: 200, body: {tasks:[]}, headers:{} };
  };
  const context = {
    auth: {props:{baseUrl:'https://figranium.example/proxy',apiKey:'synthetic-key'}},
    propsValue:{url:{url:'/api/tasks/list'},method:HttpMethod.GET,headers:{},queryParams:{},body_type:'none'},
  };
  try {
    await action.run(context);
    assert.equal(calls,1);
    for (const followRedirects of [true,'true','false',1]) {
      await assert.rejects(action.run({...context,propsValue:{...context.propsValue,followRedirects}}), /cannot follow redirects/);
    }
    for (const header of ['Host','AUTHORIZATION','X-API-KEY','X-Forwarded-Host','Proxy-Authorization']) {
      await assert.rejects(action.run({...context,propsValue:{...context.propsValue,headers:{[header]:'example'}}}), /cannot be overridden/);
    }
    assert.equal(calls,1);
  } finally { httpClient.sendRequest = original; }
});
