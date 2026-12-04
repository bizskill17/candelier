import test from 'node:test';
import assert from 'node:assert/strict';
import { contactCityName, contactCityOptions } from '../src/lib/contactCities.js';

test('City names normalize imported spacing and invisible characters', () => {
  for (const value of ['Chandigarh', ' Chandigarh ', '\tChandigarh\r\n', '\u00a0Chandigarh\u00a0', '\u200bChandigarh\ufeff'])
    assert.equal(contactCityName(value), 'Chandigarh');
  assert.equal(contactCityName(' New\u00a0  Delhi\n'), 'New Delhi');
  assert.equal(contactCityName('नवी\u00a0मुंबई'), 'नवी मुंबई');
  for (const value of [null, undefined, '', ' \t\n', '\ufeff\u200b']) assert.equal(contactCityName(value), '');
});

test('City filter choices deduplicate spacing and case without merging different cities', () => {
  assert.deepEqual(contactCityOptions([' Chandigarh ', 'Chandigarh', '\tChandigarh\n', 'CHANDIGARH', '\u00a0Chandigarh', 'New  Delhi', 'New\u00a0Delhi', 'Chandigarh Road', null, '']), [
    { value: 'Chandigarh', label: 'Chandigarh' },
    { value: 'Chandigarh Road', label: 'Chandigarh Road' },
    { value: 'New Delhi', label: 'New Delhi' },
  ]);
});
