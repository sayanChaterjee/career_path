import { describe, expect, it } from "vitest";
import { decodeExcerpt, deriveTagSkill, isVersionTag } from "../src/import/stackoverflow";

const derive = (name: string, excerpt: string) => deriveTagSkill({ name, count: 1000, excerpt });

describe("deriveTagSkill", () => {
  it("takes the product's own spelling from the excerpt", () => {
    expect(derive("grafana", "Grafana is an open-source web application for dashboards.")?.label).toBe("Grafana");
    expect(derive("mlflow", "Use this tag for questions about the machine-learning platform MLflow")?.label).toBe("MLflow");
    expect(derive("github-actions", "GitHub Actions automates software workflows.")?.label).toBe("GitHub Actions");
    expect(derive("argocd", "Argo CD - declarative continuous delivery for Kubernetes.")?.label).toBe("Argo CD");
    expect(derive("office365", "Microsoft Office 365 includes hosted service APIs.")?.label).toBe("Microsoft Office 365");
  });

  it("keeps the vendor in the label and the bare name as an alias", () => {
    const jmeter = derive("jmeter", "Apache JMeter is an open source Java application for load tests.");
    expect(jmeter).toEqual({
      label: "Apache JMeter",
      aliases: expect.arrayContaining(["JMeter", "jmeter"]),
      viaPrefix: false,
    });
  });

  it("collects expansions written in parentheses", () => {
    expect(derive("dhcp", "The Dynamic Host Configuration Protocol (DHCP) is a network protocol.")).toMatchObject({
      label: "Dynamic Host Configuration Protocol",
      aliases: expect.arrayContaining(["DHCP", "dhcp"]),
    });
    expect(derive("adt", "ADT (Android Development Tools) is a plugin for Eclipse.")).toMatchObject({
      label: "Android Development Tools",
      aliases: expect.arrayContaining(["ADT"]),
    });
    expect(derive("jupyter", "Jupyter is a collection of environments for interactive computing.")?.label).toBe("Jupyter");
    expect(derive("dbt", "Questions about dbt (data build tool), a command line tool.")).toMatchObject({
      label: "dbt",
      aliases: expect.arrayContaining(["data build tool"]),
    });
  });

  it("falls back to the name without a platform prefix, and says so", () => {
    expect(derive("android-espresso", "Espresso is a library for writing Android UI tests.")).toMatchObject({
      label: "Espresso",
      aliases: expect.arrayContaining(["android espresso"]),
      viaPrefix: true,
    });
    expect(derive("grafana", "Grafana is an open-source web application.")?.viaPrefix).toBe(false);
  });

  it("skips general programming concepts", () => {
    expect(derive("string", "A string is a finite sequence of symbols.")).toBeNull();
    expect(derive("arrays", "An array is an ordered data structure.")).toBeNull();
    expect(derive("loops", "Loops are a type of control flow structure in programming.")).toBeNull();
    expect(derive("recursion", "Recursion is a kind of function call in which a function calls itself.")).toBeNull();
    expect(derive("enterprise", "Enterprise refers to software for business entities.")).toBeNull();
    expect(derive("worker", "In software, the term worker describes a long-running process in an application.")).toBeNull();
    expect(derive("package", "Package broadly refers to a unit of built software.")).toBeNull();
    expect(derive("keyerror", "In Python, a KeyError is an exception type raised by the runtime.")).toBeNull();
    expect(derive("containers", "Containers are collections of other objects in a library.")).toBeNull();
    expect(derive("testing", "Questions about testing software with a framework.")).toBeNull();
    expect(derive("datetime-format", "Use for questions about datetime-format strings in a library.")).toBeNull();
  });

  it("skips tags whose excerpt never names them", () => {
    expect(derive("foo-bar", "Questions about something else entirely.")).toBeNull();
    expect(deriveTagSkill({ name: "x", count: 1, excerpt: null })).toBeNull();
  });

  it("adds the unversioned name for version tags", () => {
    expect(derive("dagger-2", "Dagger 2 is a dependency injection framework for Java.")).toMatchObject({
      label: "Dagger 2",
      aliases: expect.arrayContaining(["dagger"]),
    });
  });
});

describe("helpers", () => {
  it("drops expansions that are not names", () => {
    const devops = derive("devops", 'DevOps ("development" and "operations") is a software methodology.');
    expect(devops?.aliases).not.toContain('"development" and "operations"');
  });

  it("decodes HTML entities and drops links", () => {
    expect(decodeExcerpt("Google&#39;s tool &quot;X&quot; see https://x.dev/a now")).toBe(`Google's tool "X" see now`);
  });

  it("recognises version tags", () => {
    expect(isVersionTag("python-3.x")).toBe(true);
    expect(isVersionTag("angular-8")).toBe(true);
    expect(isVersionTag("office365")).toBe(false);
    expect(isVersionTag("retrofit2")).toBe(false);
  });
});
