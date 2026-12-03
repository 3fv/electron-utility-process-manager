// noinspection JSUnresolvedReference
try {
  require.resolve("fs-extra")
  
  /** Node's path module. */
  const Assert = require("node:assert"),
    Path = require("node:path"),
    /** Node's file system module. */
    Fs = require("node:fs"),
    WorkDir = Path.resolve(__dirname),
    WorkPkgFile = Path.join(WorkDir, "package.json"),
    WorkPkg = require(WorkPkgFile),
    WorkPkgName = WorkPkg.name,
    RootPkgDir = Path.resolve(WorkDir, "..")

  /**
   * Whether a path names a directory; a path that cannot be read is none.
   *
   * @param {string} dirPath the path to check
   * @returns {boolean} true for a directory
   */
  function isDirectory(dirPath) {
    try {
      return Fs.lstatSync(dirPath).isDirectory()
    } catch {
      return false
    }
  }

  /** The directories that hold local working copies of packages to link. */
  const pkgRoots = [RootPkgDir],
    /** The local directory of each package found, by package name. */
    localOverrides = {}

  for (const pkgRoot of pkgRoots) {
    console.info(`Loading packages from ${pkgRoot}`)
    Fs.readdirSync(pkgRoot)
      .map(name => Path.join(pkgRoot, name))
      .filter(dir => isDirectory(dir) && dir !== WorkDir)
      .map(dir => [dir, Path.join(dir, "package.json")])
      .filter(([, pkgFile]) => Fs.existsSync(pkgFile))
      .forEach(([dir, pkgFile]) => {
        try {
          const pkg = require(pkgFile)
          Assert.ok(pkg.name !== WorkPkgName, `${WorkPkgName} should be filtered (${WorkDir})`)
          console.info(`Loading package ${pkg.name} from ${dir}`)
          localOverrides[pkg.name] = dir
        } catch (err) {
          console.error(`Failed to load package from ${dir}: ${err.message}`, err)
        }
      })
  }

  /**
   * pnpm's `readPackage` hook: links every dependency that has a local working
   * copy to that copy.
   *
   * @param {object} pkg the manifest pnpm read
   * @returns {object} the manifest with the local links
   */
  const readPackage = pkg => {
    Object.entries(localOverrides).forEach(([name, localPath]) => {
      if (pkg.dependencies && pkg.dependencies[name]) {
        pkg.dependencies[name] = `link:${localPath}`
        //context.log(`Linked ${name} -> ${localPath}`)
      }
      if (pkg.devDependencies && pkg.devDependencies[name]) {
        pkg.devDependencies[name] = `link:${localPath}`
        //context.log(`Linked ${name} -> ${localPath}`)
      }
    })
    return pkg
  }

  module.exports = {
    hooks: {
      readPackage
    }
  }
} catch {
  console.log("After this install completes, please try again to link packages.")

  module.exports = {
    hooks: {}
  }
}
