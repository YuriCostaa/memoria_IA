import test from 'node:test';
import assert from 'node:assert/strict';
import { redact } from '../src/redact.js';

test('mascara par senha: valor', () => {
  assert.equal(redact('Usuario: root Senha: Abc12345xyz Servico'), 'Usuario: root Senha: [OCULTO] Servico');
  assert.equal(redact('password=hunter2hunter2'), 'password=[OCULTO]');
});
test('mascara formatos conhecidos', () => {
  assert.equal(redact('chave sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA fim'), 'chave [OCULTO] fim');
  assert.equal(redact('ghp_' + 'a'.repeat(36)), '[OCULTO]');
});
test('nao altera texto normal nem valores curtos', () => {
  assert.equal(redact('o token de acesso expira'), 'o token de acesso expira');
  assert.equal(redact('senha: abc'), 'senha: abc');
});
test('idempotente', () => {
  const once = redact('Senha: Abc12345xyz');
  assert.equal(redact(once), once);
});
