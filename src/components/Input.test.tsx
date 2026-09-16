import { render, screen } from '@testing-library/react-native';
import React from 'react';

import { Input } from './Input';

describe('Input', () => {
  it('names the field after its visible label', () => {
    render(<Input label="Time estimate" placeholder="e.g. 30" value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('Time estimate')).toBeTruthy();
  });

  it('falls back to the placeholder where there is no label', () => {
    // Most fields in the app are placeholder-only. A placeholder is not a name:
    // it stops being announced the moment the field has text in it.
    render(<Input placeholder="What needs doing?" value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('What needs doing?')).toBeTruthy();
  });

  it('keeps the name when the field already has text', () => {
    render(<Input placeholder="What needs doing?" value="Buy milk" onChangeText={() => {}} />);
    expect(screen.getByLabelText('What needs doing?')).toBeTruthy();
  });

  it('describes the field with its error, so the reason is spoken too', () => {
    render(
      <Input
        label="Title"
        error="Title is required"
        value=""
        onChangeText={() => {}}
        testID="field"
      />,
    );
    expect(screen.getByTestId('field').props.accessibilityHint).toBe('Title is required');
  });

  it('lets a caller override the name', () => {
    render(
      <Input placeholder="e.g. 30" accessibilityLabel="Minutes" value="" onChangeText={() => {}} />,
    );
    expect(screen.getByLabelText('Minutes')).toBeTruthy();
  });
});
