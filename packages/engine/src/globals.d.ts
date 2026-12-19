// The engine runs in browsers, Workers and Node, which all provide structuredClone,
// but it is typed without DOM or Node libraries.
declare function structuredClone<T>(value: T): T;
