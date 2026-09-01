/**
 * The demo account's id.
 *
 * Lives here rather than in `utils/demoSeed` so the stores can recognise the
 * demo user without importing ninety days of fixture data — and so the one
 * place that decides "is this a real account?" is a constant, not a string
 * repeated across the store layer.
 */
export const DEMO_USER_ID = 'demo-user-000';
