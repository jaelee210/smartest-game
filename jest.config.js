module.exports = {
  testEnvironment: "node",
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: {
          rootDir: ".",
          moduleResolution: "node",
          ignoreDeprecations: "6.0",
        },
      },
    ],
  },
};
