import { animateLayout } from './animation';

describe('animateLayout', () => {
  it('calls LayoutAnimation.configureNext without throwing', () => {
    expect(animateLayout).not.toThrow();

    animateLayout();
    animateLayout();
  });
});
