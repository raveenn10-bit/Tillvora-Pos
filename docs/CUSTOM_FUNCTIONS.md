# A function for one customer
Every customer runs the same program. A custom function is in it for everybody, switched off, and works only where the licence names it. The licence is signed, so nobody can switch it on by changing a file.

## Make one
1. Add a line to `shared/custom-features.json`: an id that starts with `x_`, names in English and Sinhala, and the first version that has it.
2. Engine, `core/src/lib.rs`: add its commands to `access()`, and to `custom_function()` with that id. The engine then refuses them without the licence.
3. Screens: show the part only when `useApp().custom("x_...")` is true.
4. Test it with and without the licence, raise the version, release.

## Give it to one customer
1. Admin, **Licences**, find the customer, **Custom functions**, tick it, enter the authenticator code.
2. The customer installs the new version, opens **Settings, Licence** and presses **Check for licence changes**. Internet is needed for that moment only. Without internet, the activation file does the same.

To take it away, untick it. The computer notices at its next licence check, not before, because it works offline. The customer's data stays.

`x_sample` does nothing except show its name on the Licence screen. Use it to try the steps.
