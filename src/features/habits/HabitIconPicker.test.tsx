import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { firstEmoji, isIconName } from '@/components/HabitIcon';

import { HabitColorPicker, HabitIconPicker } from './HabitIconPicker';

describe('a habit icon is an icon name or an emoji', () => {
  it('knows the bundled icons', () => {
    expect(isIconName('water-outline')).toBe(true);
    expect(isIconName('🧘')).toBe(false);
    expect(isIconName(undefined)).toBe(false);
  });

  it('takes the first emoji whole, and nothing that is not one', () => {
    expect(firstEmoji('🧘‍♀️ morning')).toBe('🧘‍♀️');
    expect(firstEmoji('go 🥾')).toBe('🥾');
    expect(firstEmoji('👍🏽')).toBe('👍🏽');
    expect(firstEmoji('abc')).toBeNull();
  });
});

describe('HabitIconPicker', () => {
  it('searches the whole icon set', () => {
    const onChange = jest.fn();
    render(<HabitIconPicker icon="water-outline" color="#7E9B8A" onChange={onChange} />);
    fireEvent.press(screen.getByText('More icons'));
    fireEvent.changeText(screen.getByLabelText('Search icons'), 'rocket');
    fireEvent.press(screen.getByLabelText('Icon rocket'));
    expect(onChange).toHaveBeenCalledWith('rocket-outline');
  });

  it('sets an emoji typed into the emoji field', () => {
    const onChange = jest.fn();
    render(<HabitIconPicker icon="water-outline" color="#7E9B8A" onChange={onChange} />);
    fireEvent.press(screen.getByText('Emoji'));
    fireEvent.changeText(screen.getByLabelText('Emoji for this habit'), 'x🥾');
    expect(onChange).toHaveBeenCalledWith('🥾');
  });

  it('keeps a chosen emoji visible among the quick picks', () => {
    render(<HabitIconPicker icon="🧘" color="#7E9B8A" onChange={() => {}} />);
    expect(screen.getByLabelText('Emoji 🧘').props.accessibilityState).toEqual({ selected: true });
  });
});

describe('HabitColorPicker', () => {
  it('takes a typed hex colour, with or without the hash', () => {
    const onChange = jest.fn();
    render(<HabitColorPicker color="#7E9B8A" onChange={onChange} />);
    const input = screen.getByLabelText('Custom colour as a hex code');
    fireEvent.changeText(input, '4f8fa3');
    expect(onChange).toHaveBeenLastCalledWith('#4F8FA3');
    onChange.mockClear();
    fireEvent.changeText(input, '#12');
    expect(onChange).not.toHaveBeenCalled();
  });
});
