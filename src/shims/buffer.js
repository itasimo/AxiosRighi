export class Buffer {
    static from(str: string) {
        return {
            toString: () => str,
            length: str.length
        };
    }
}
export default { Buffer };
