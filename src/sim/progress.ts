/** Called now and then during long work, with the share done so far and what is happening. */
export type OnProgress = (done: number, text: string) => void;
