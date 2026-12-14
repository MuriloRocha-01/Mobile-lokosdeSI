/// <reference types="jest" />
// Ambiente dos testes de tela: nada de rede, disco ou vibração de verdade.
jest.mock('../../src/services/storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}))
jest.mock('../../src/utils/haptics', () => ({ tap: jest.fn(), success: jest.fn(), warning: jest.fn() }))
// Confirmar uma ação destrutiva vira "o usuário tocou em confirmar", para o teste seguir em frente.
jest.mock('../../src/utils/confirm', () => ({
  confirmAction: jest.fn((_title: string, _message: string, _label: string, onConfirm: () => void) => onConfirm()),
  confirmDestructive: jest.fn((_title: string, _message: string, _label: string, onConfirm: () => void) => onConfirm()),
}))
