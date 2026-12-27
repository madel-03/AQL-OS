/* global AudioWorkletProcessor, registerProcessor */
// Only the input goes to the page. The output is silent to avoid feedback.
class WakeInput extends AudioWorkletProcessor {
  buffer = new Float32Array(1024);
  offset = 0;
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples) for (const sample of samples) {
      this.buffer[this.offset++] = sample;
      if (this.offset === this.buffer.length) {
        this.port.postMessage(this.buffer);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('locken-input', WakeInput);
