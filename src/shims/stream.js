export class Readable {
    pipe() {
        return this
    }
    on() {
        return this
    }
}
export class Writable {
    write() {}
    end() {}
}
export class Transform extends Readable {}
export const Duplex = Readable
export default { Readable, Writable, Transform, Duplex }
