/**
 * An error the reader is meant to see. The code picks the text in the language of the page;
 * the message in English stays for the console and for the tests.
 */
export class LabError extends Error {
  constructor(code, { cause, ...params } = {}) {
    super(`${code}${Object.keys(params).length ? ` ${JSON.stringify(params)}` : ''}`, cause ? { cause } : undefined);
    this.name = 'LabError';
    this.code = code;
    this.params = params;
  }
}
