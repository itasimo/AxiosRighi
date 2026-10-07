export const statSync = () => ({ size: 0 });
export const createReadStream = () => ({ on: () => {} });
export const promises = {
    stat: async () => ({ size: 0 }),
    readFile: async () => Buffer.from(''),
    writeFile: async () => {}
};
export default { statSync, createReadStream, promises };
